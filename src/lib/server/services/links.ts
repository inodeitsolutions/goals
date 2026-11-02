import { getModule } from '../integrations/registry';
import { getIntegration } from '../repos/integrations';
import { listIntegrationTasks, listRulesForIntegration, replaceLinks } from '../repos/tasks';
import type { UserContext } from '../repos/scope';

/**
 * Recomputes which tasks belong to which goal/phase for one integration, from its link rules and
 * the provider-defined `match`. Call after a sync or after rules change. A phase rule wins over
 * a goal-level rule for the same task, so the task is attributed to the phase.
 */
export async function rebuildLinks(ctx: UserContext, integrationId: string): Promise<number> {
	const integration = await getIntegration(ctx, integrationId);
	const mod = integration && getModule(integration.providerId);
	if (!integration || !mod) return 0;

	const [rules, tasks] = await Promise.all([
		listRulesForIntegration(ctx, integrationId),
		listIntegrationTasks(ctx, integrationId)
	]);

	const links = new Map<
		string,
		{ goalId: string; phaseId: string | null; taskId: string; viaRuleId: string }
	>();
	for (const rule of rules) {
		const def = mod.manifest.ruleTypes.find((r) => r.id === rule.ruleType);
		const params = def?.paramsSchema.safeParse(rule.params);
		if (!def || !params?.success) continue; // unknown/invalid rules link nothing
		for (const task of tasks) {
			if (!def.match(task, params.data)) continue;
			const key = `${rule.goalId}\u0000${task.id}`;
			const prev = links.get(key);
			if (!prev || (rule.phaseId && !prev.phaseId)) {
				links.set(key, {
					goalId: rule.goalId,
					phaseId: rule.phaseId,
					taskId: task.id,
					viaRuleId: rule.id
				});
			}
		}
	}
	await replaceLinks(ctx, integrationId, [...links.values()]);
	return links.size;
}
