import { dateIn, type BoardTask } from '../../core/calendar';
import { getModule } from '../integrations/registry';
import { listIntegrations } from '../repos/integrations';
import { listLinkedTasks } from '../repos/tasks';
import type { UserContext } from '../repos/scope';

const DAY_MS = 86_400_000;
const COMPLETED_DAYS = 90;

/**
 * Goal-linked tasks shaped for the kanban/calendar. A task linked to several goals appears once,
 * listing all of them. Dates are resolved in the user's time zone.
 */
export async function buildBoardTasks(
	ctx: UserContext,
	opts: { timezone: string; goalId?: string; now?: Date }
): Promise<BoardTask[]> {
	const now = opts.now ?? new Date();
	const rows = await listLinkedTasks(ctx, {
		goalId: opts.goalId,
		completedSince: new Date(now.getTime() - COMPLETED_DAYS * DAY_MS)
	});
	const integrations = await listIntegrations(ctx);
	const withFeature = (f: 'complete' | 'reschedule' | 'estimate') =>
		new Set(
			integrations
				.filter((i) => getModule(i.providerId)?.manifest.taskFeatures?.[f])
				.map((i) => i.id)
		);
	const completable = withFeature('complete');
	const reschedulable = withFeature('reschedule');
	const estimable = withFeature('estimate');
	const byTask = new Map<string, BoardTask>();
	for (const { task, goalId, goalTitle, phaseTitle } of rows) {
		const existing = byTask.get(task.id);
		if (existing) {
			if (!existing.goals.some((g) => g.id === goalId))
				existing.goals.push({ id: goalId, title: goalTitle });
			continue;
		}
		byTask.set(task.id, {
			id: task.id,
			title: task.title,
			status: task.status,
			dueDate: task.dueDate,
			completedDate: task.completedAt ? dateIn(opts.timezone, task.completedAt) : null,
			priority: Math.min(4, Math.max(1, task.priority)) as BoardTask['priority'],
			url: task.url,
			goals: [{ id: goalId, title: goalTitle }],
			phaseTitle,
			canComplete: completable.has(task.integrationId),
			canReschedule: reschedulable.has(task.integrationId),
			durationMin: task.durationMin,
			canEstimate: estimable.has(task.integrationId)
		});
	}
	return [...byTask.values()];
}
