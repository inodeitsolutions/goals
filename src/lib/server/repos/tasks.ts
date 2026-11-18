import { and, asc, desc, eq, gte, inArray, isNull, or } from 'drizzle-orm';
import { db } from '../db';
import {
	externalContainers,
	externalRefs,
	goalPhases,
	goalTaskLinks,
	goals,
	linkRules,
	tasks
} from '../db/schema';
import { newId } from '../db/columns';
import type { Task } from '../../core/types';
import { getGoal } from './goals';
import { getIntegration } from './integrations';
import { NotFoundError, owned, withOwner, type UserContext } from './scope';

export type TaskRow = typeof tasks.$inferSelect;
export type LinkRule = typeof linkRules.$inferSelect;
export type ContainerRow = typeof externalContainers.$inferSelect;

/** What the sync runner hands over; mirrors the SDK's TaskInput without importing it. */
export interface TaskUpsert {
	externalId: string;
	title: string;
	description?: string | null;
	status: 'open' | 'completed';
	dueDate: string | null;
	priority: 1 | 2 | 3 | 4;
	completedAt: Date | null;
	containerIds: string[];
	tags: string[];
	url: string | null;
	durationMin?: number | null;
}

export const toCoreTask = (r: TaskRow): Task => ({
	id: r.id,
	title: r.title,
	status: r.status,
	dueDate: r.dueDate,
	priority: Math.min(4, Math.max(1, r.priority)) as Task['priority'],
	completedAt: r.completedAt,
	containerIds: r.containerIds,
	tags: r.tags,
	url: r.url,
	durationMin: r.durationMin
});

const CHUNK = 200;
const TASK_REF = 'task';

// --- sync writes ------------------------------------------------------------------------

/** Insert or update provider tasks, keyed by (integration, external id). Idempotent. */
export async function upsertTasks(
	ctx: UserContext,
	integrationId: string,
	items: TaskUpsert[]
): Promise<{ inserted: number; updated: number }> {
	if (!(await getIntegration(ctx, integrationId))) throw new NotFoundError('integration');
	let inserted = 0;
	let updated = 0;
	for (let i = 0; i < items.length; i += CHUNK) {
		const chunk = items.slice(i, i + CHUNK);
		await db.transaction(async (tx) => {
			const refs = await tx
				.select()
				.from(externalRefs)
				.where(
					owned(
						ctx,
						externalRefs,
						and(
							eq(externalRefs.integrationId, integrationId),
							eq(externalRefs.entityType, TASK_REF),
							inArray(
								externalRefs.externalId,
								chunk.map((c) => c.externalId)
							)
						)
					)
				);
			const known = new Map(refs.map((r) => [r.externalId, r.internalId]));
			const newTasks: (typeof tasks.$inferInsert)[] = [];
			const newRefs: (typeof externalRefs.$inferInsert)[] = [];
			for (const t of chunk) {
				const values = {
					title: t.title.slice(0, 1024),
					description: t.description ?? null,
					status: t.status,
					dueDate: t.dueDate,
					priority: t.priority,
					durationMin: t.durationMin ?? null,
					containerIds: t.containerIds,
					tags: t.tags,
					url: t.url,
					completedAt: t.completedAt,
					deletedAt: null
				};
				const existing = known.get(t.externalId);
				if (existing) {
					await tx
						.update(tasks)
						.set(values)
						.where(owned(ctx, tasks, eq(tasks.id, existing)));
					updated++;
				} else {
					const id = newId();
					newTasks.push(withOwner(ctx, { id, integrationId, ...values }));
					newRefs.push(
						withOwner(ctx, {
							integrationId,
							entityType: TASK_REF,
							externalId: t.externalId,
							internalId: id
						})
					);
					inserted++;
				}
			}
			if (newTasks.length) {
				await tx.insert(tasks).values(newTasks);
				await tx.insert(externalRefs).values(newRefs);
			}
		});
	}
	return { inserted, updated };
}

async function taskRefs(ctx: UserContext, integrationId: string) {
	return db
		.select({ externalId: externalRefs.externalId, internalId: externalRefs.internalId })
		.from(externalRefs)
		.where(
			owned(
				ctx,
				externalRefs,
				and(eq(externalRefs.integrationId, integrationId), eq(externalRefs.entityType, TASK_REF))
			)
		);
}

export async function softDeleteTasks(
	ctx: UserContext,
	integrationId: string,
	externalIds: string[]
): Promise<number> {
	if (externalIds.length === 0) return 0;
	const wanted = new Set(externalIds);
	const ids = (await taskRefs(ctx, integrationId))
		.filter((r) => wanted.has(r.externalId))
		.map((r) => r.internalId);
	return markDeleted(ctx, ids);
}

/** After a full snapshot: open tasks the provider no longer reports are gone. */
export async function softDeleteOpenTasksNotIn(
	ctx: UserContext,
	integrationId: string,
	keepExternalIds: Set<string>
): Promise<number> {
	const refs = await taskRefs(ctx, integrationId);
	const open = await db
		.select({ id: tasks.id })
		.from(tasks)
		.where(
			owned(
				ctx,
				tasks,
				and(
					eq(tasks.integrationId, integrationId),
					eq(tasks.status, 'open'),
					isNull(tasks.deletedAt)
				)
			)
		);
	const openIds = new Set(open.map((o) => o.id));
	const stale = refs.filter((r) => openIds.has(r.internalId) && !keepExternalIds.has(r.externalId));
	return markDeleted(
		ctx,
		stale.map((r) => r.internalId)
	);
}

async function markDeleted(ctx: UserContext, ids: string[]): Promise<number> {
	for (let i = 0; i < ids.length; i += CHUNK) {
		await db
			.update(tasks)
			.set({ deletedAt: new Date() })
			.where(owned(ctx, tasks, inArray(tasks.id, ids.slice(i, i + CHUNK))));
	}
	return ids.length;
}

export async function upsertContainers(
	ctx: UserContext,
	integrationId: string,
	list: { externalId: string; kind: string; name: string; parentExternalId?: string }[]
): Promise<void> {
	if (list.length === 0) return;
	const existing = await db
		.select()
		.from(externalContainers)
		.where(owned(ctx, externalContainers, eq(externalContainers.integrationId, integrationId)));
	const key = (kind: string, id: string) => `${kind}\u0000${id}`;
	const known = new Map(existing.map((c) => [key(c.kind, c.externalId), c]));
	const fresh: (typeof externalContainers.$inferInsert)[] = [];
	for (const c of list) {
		const old = known.get(key(c.kind, c.externalId));
		if (!old)
			fresh.push(
				withOwner(ctx, { integrationId, ...c, parentExternalId: c.parentExternalId ?? null })
			);
		else if (old.name !== c.name || (old.parentExternalId ?? undefined) !== c.parentExternalId) {
			await db
				.update(externalContainers)
				.set({ name: c.name, parentExternalId: c.parentExternalId ?? null })
				.where(owned(ctx, externalContainers, eq(externalContainers.id, old.id)));
		}
	}
	for (let i = 0; i < fresh.length; i += CHUNK) {
		await db.insert(externalContainers).values(fresh.slice(i, i + CHUNK));
	}
}

export async function deleteContainers(
	ctx: UserContext,
	integrationId: string,
	list: { kind: string; externalId: string }[]
): Promise<void> {
	for (const c of list) {
		await db
			.delete(externalContainers)
			.where(
				owned(
					ctx,
					externalContainers,
					and(
						eq(externalContainers.integrationId, integrationId),
						eq(externalContainers.kind, c.kind),
						eq(externalContainers.externalId, c.externalId)
					)
				)
			);
	}
}

// --- reads ------------------------------------------------------------------------------

export async function listContainers(
	ctx: UserContext,
	integrationId?: string
): Promise<ContainerRow[]> {
	return db
		.select()
		.from(externalContainers)
		.where(
			owned(
				ctx,
				externalContainers,
				integrationId ? eq(externalContainers.integrationId, integrationId) : undefined
			)
		)
		.orderBy(asc(externalContainers.kind), asc(externalContainers.name));
}

/** Live (not soft-deleted) tasks of one integration, as core tasks. */
export async function listIntegrationTasks(
	ctx: UserContext,
	integrationId: string
): Promise<Task[]> {
	const rows = await db
		.select()
		.from(tasks)
		.where(owned(ctx, tasks, and(eq(tasks.integrationId, integrationId), isNull(tasks.deletedAt))));
	return rows.map(toCoreTask);
}

export async function listOpenTasks(
	ctx: UserContext,
	limit = 300
): Promise<(Task & { integrationId: string })[]> {
	const rows = await db
		.select()
		.from(tasks)
		.where(owned(ctx, tasks, and(eq(tasks.status, 'open'), isNull(tasks.deletedAt))))
		.orderBy(asc(tasks.title))
		.limit(limit);
	return rows.map((r) => ({ ...toCoreTask(r), integrationId: r.integrationId }));
}

export interface LinkedTask extends Task {
	phaseId: string | null;
	integrationId: string;
}

/** Tasks linked to a goal (via any rule), live only. */
export async function listGoalTasks(ctx: UserContext, goalId: string): Promise<LinkedTask[]> {
	const rows = await db
		.select({ t: tasks, phaseId: goalTaskLinks.phaseId })
		.from(goalTaskLinks)
		.innerJoin(tasks, eq(tasks.id, goalTaskLinks.taskId))
		.where(
			and(owned(ctx, goalTaskLinks), eq(goalTaskLinks.goalId, goalId), isNull(tasks.deletedAt))
		)
		.orderBy(asc(tasks.dueDate), desc(tasks.priority));
	return rows.map((r) => ({
		...toCoreTask(r.t),
		phaseId: r.phaseId,
		integrationId: r.t.integrationId
	}));
}

// --- link rules -------------------------------------------------------------------------

export async function listRules(ctx: UserContext, goalId: string): Promise<LinkRule[]> {
	return db
		.select()
		.from(linkRules)
		.where(owned(ctx, linkRules, eq(linkRules.goalId, goalId)));
}

export async function listRulesForIntegration(
	ctx: UserContext,
	integrationId: string
): Promise<LinkRule[]> {
	return db
		.select()
		.from(linkRules)
		.where(owned(ctx, linkRules, eq(linkRules.integrationId, integrationId)));
}

export async function addRule(
	ctx: UserContext,
	input: {
		goalId: string;
		phaseId?: string | null;
		integrationId: string;
		ruleType: string;
		params: Record<string, unknown>;
	}
): Promise<void> {
	// Every foreign id must belong to the caller (and the phase to that goal).
	if (!(await getGoal(ctx, input.goalId))) throw new NotFoundError('goal');
	if (!(await getIntegration(ctx, input.integrationId))) throw new NotFoundError('integration');
	if (input.phaseId) {
		const [p] = await db
			.select({ id: goalPhases.id })
			.from(goalPhases)
			.where(
				owned(
					ctx,
					goalPhases,
					and(eq(goalPhases.id, input.phaseId), eq(goalPhases.goalId, input.goalId))
				)
			);
		if (!p) throw new NotFoundError('phase');
	}
	await db.insert(linkRules).values(withOwner(ctx, { ...input, phaseId: input.phaseId ?? null }));
}

/** Returns the integration the rule belonged to, so the caller can rebuild its links. */
export async function deleteRule(ctx: UserContext, ruleId: string): Promise<string | null> {
	const [rule] = await db
		.select()
		.from(linkRules)
		.where(owned(ctx, linkRules, eq(linkRules.id, ruleId)));
	if (!rule) return null;
	await db.delete(linkRules).where(owned(ctx, linkRules, eq(linkRules.id, ruleId)));
	return rule.integrationId;
}

/** Replace all materialized links produced by this integration's rules. */
export async function replaceLinks(
	ctx: UserContext,
	integrationId: string,
	links: { goalId: string; phaseId: string | null; taskId: string; viaRuleId: string }[]
): Promise<void> {
	await db.transaction(async (tx) => {
		// Drop every link on this integration's tasks; they are recomputed from the current rules.
		const stale = await tx
			.select({ id: goalTaskLinks.id, via: goalTaskLinks.viaRuleId })
			.from(goalTaskLinks)
			.innerJoin(tasks, eq(tasks.id, goalTaskLinks.taskId))
			.where(and(owned(ctx, goalTaskLinks), eq(tasks.integrationId, integrationId)));
		const staleIds = stale.map((s) => s.id);
		for (let i = 0; i < staleIds.length; i += CHUNK) {
			await tx
				.delete(goalTaskLinks)
				.where(owned(ctx, goalTaskLinks, inArray(goalTaskLinks.id, staleIds.slice(i, i + CHUNK))));
		}
		for (let i = 0; i < links.length; i += CHUNK) {
			await tx
				.insert(goalTaskLinks)
				.values(links.slice(i, i + CHUNK).map((l) => withOwner(ctx, l)));
		}
	});
}

export interface LinkedTaskRow {
	task: TaskRow;
	goalId: string;
	goalTitle: string;
	phaseTitle: string | null;
}

/**
 * Tasks linked to goals, one row per (task, goal). Without `goalId` only ACTIVE goals count;
 * completed tasks older than `completedSince` are left out to keep the payload bounded.
 */
export async function listLinkedTasks(
	ctx: UserContext,
	opts: { goalId?: string; completedSince: Date }
): Promise<LinkedTaskRow[]> {
	const rows = await db
		.select({
			task: tasks,
			goalId: goals.id,
			goalTitle: goals.title,
			phaseTitle: goalPhases.title
		})
		.from(goalTaskLinks)
		.innerJoin(tasks, eq(tasks.id, goalTaskLinks.taskId))
		.innerJoin(goals, eq(goals.id, goalTaskLinks.goalId))
		.leftJoin(goalPhases, eq(goalPhases.id, goalTaskLinks.phaseId))
		.where(
			and(
				owned(ctx, goalTaskLinks),
				isNull(tasks.deletedAt),
				opts.goalId ? eq(goals.id, opts.goalId) : eq(goals.status, 'active'),
				or(eq(tasks.status, 'open'), gte(tasks.completedAt, opts.completedSince))
			)
		);
	return rows;
}

export async function getRule(ctx: UserContext, ruleId: string): Promise<LinkRule | undefined> {
	const [r] = await db
		.select()
		.from(linkRules)
		.where(owned(ctx, linkRules, eq(linkRules.id, ruleId)));
	return r;
}

/** A live task together with the provider's own id for it. */
export async function getTaskWithRef(
	ctx: UserContext,
	taskId: string
): Promise<{ task: TaskRow; externalId: string } | undefined> {
	const [row] = await db
		.select({ task: tasks, externalId: externalRefs.externalId })
		.from(tasks)
		.innerJoin(
			externalRefs,
			and(eq(externalRefs.internalId, tasks.id), eq(externalRefs.entityType, TASK_REF))
		)
		.where(owned(ctx, tasks, and(eq(tasks.id, taskId), isNull(tasks.deletedAt))));
	return row;
}

/** Local mirror of a due date we just set at the provider (the next sync confirms it). */
export async function setTaskDueDate(
	ctx: UserContext,
	taskId: string,
	dueDate: string | null
): Promise<void> {
	await db
		.update(tasks)
		.set({ dueDate })
		.where(owned(ctx, tasks, eq(tasks.id, taskId)));
}

/** Local mirror of an estimate we just set at the provider. */
export async function setTaskDuration(
	ctx: UserContext,
	taskId: string,
	durationMin: number | null
): Promise<void> {
	await db
		.update(tasks)
		.set({ durationMin })
		.where(owned(ctx, tasks, eq(tasks.id, taskId)));
}

export async function markTaskCompleted(
	ctx: UserContext,
	taskId: string,
	at = new Date()
): Promise<void> {
	await db
		.update(tasks)
		.set({ status: 'completed', completedAt: at })
		.where(owned(ctx, tasks, eq(tasks.id, taskId)));
}
