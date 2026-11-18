import { createHash } from 'node:crypto';
import { planDeadlineSync } from '../../core/deadline-sync';
import { config } from '../config';
import type { DeadlineEvent, DeadlineProvider } from '../integrations/sdk';
import { listGoals, listPhases } from '../repos/goals';
import { deletePushedRef, listPushedRefs, putPushedRef } from '../repos/refs';
import type { UserContext } from '../repos/scope';

const REF = 'deadline';

/** Phase deadlines of active goals as calendar events (done ones keep a check mark). */
export async function desiredDeadlines(ctx: UserContext): Promise<DeadlineEvent[]> {
	const origin = config().ORIGIN?.replace(/\/$/, '');
	const out: DeadlineEvent[] = [];
	for (const goal of await listGoals(ctx)) {
		for (const p of await listPhases(ctx, goal.id)) {
			const done = p.completedAt !== null;
			out.push({
				key: p.id,
				title: `${done ? '✓ ' : ''}${goal.title}: ${p.title}`,
				date: p.dueDate,
				done,
				url: origin ? `${origin}/goals/${goal.id}` : undefined
			});
		}
	}
	return out;
}

const versionOf = (e: DeadlineEvent) =>
	createHash('sha1')
		.update(JSON.stringify([e.title, e.date, e.done, e.url ?? '']))
		.digest('hex');

/**
 * Pushes phase deadlines to a calendar: creates, updates and deletes events so the calendar
 * mirrors the app. Idempotent; refs remember what was written and in which version.
 */
export async function pushDeadlines(
	ctx: UserContext,
	integrationId: string,
	provider: DeadlineProvider
): Promise<{ created: number; changed: number; deleted: number }> {
	const desired = (await desiredDeadlines(ctx)).map((e) => ({ ...e, version: versionOf(e) }));
	const known = (await listPushedRefs(ctx, integrationId, REF)).map((r) => ({
		key: r.internalId,
		externalId: r.externalId,
		version: r.version
	}));
	const plan = planDeadlineSync(desired, known);
	const save = (key: string, externalId: string, version: string) =>
		putPushedRef(ctx, integrationId, REF, { internalId: key, externalId, version });

	for (const d of plan.create) await save(d.key, await provider.upsertDeadline(null, d), d.version);
	for (const { item, externalId } of plan.update)
		await save(item.key, await provider.upsertDeadline(externalId, item), item.version);
	for (const k of plan.remove) {
		await provider.deleteDeadline(k.externalId);
		await deletePushedRef(ctx, integrationId, REF, k.key);
	}
	return { created: plan.create.length, changed: plan.update.length, deleted: plan.remove.length };
}
