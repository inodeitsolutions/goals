import { and, asc, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import { db } from '../db';
import { goalNotes, goalPhases, goals } from '../db/schema';
import type { GoalStatus, GoalType } from '../../core/types';
import { NotFoundError, owned, withOwner, type UserContext } from './scope';

export type Goal = typeof goals.$inferSelect;
export type Phase = typeof goalPhases.$inferSelect;
export type Note = typeof goalNotes.$inferSelect;

export interface GoalInput {
	type: GoalType;
	title: string;
	description?: string | null;
	why?: string | null;
	area?: string | null;
	startDate?: string | null;
	targetDate?: string | null;
	inactivityDays?: number;
	weeklyTarget?: number | null;
}

export async function createGoal(ctx: UserContext, input: GoalInput): Promise<Goal> {
	const values = withOwner(ctx, { ...input });
	const [res] = await db.insert(goals).values(values).$returningId();
	return (await getGoal(ctx, res.id))!;
}

export async function getGoal(ctx: UserContext, id: string): Promise<Goal | undefined> {
	const [g] = await db
		.select()
		.from(goals)
		.where(owned(ctx, goals, eq(goals.id, id)));
	return g;
}

export async function listGoals(
	ctx: UserContext,
	opts: { statuses?: GoalStatus[] } = {}
): Promise<Goal[]> {
	const statuses = opts.statuses ?? ['active'];
	return db
		.select()
		.from(goals)
		.where(owned(ctx, goals, inArray(goals.status, statuses)))
		.orderBy(asc(goals.sortOrder), asc(goals.createdAt));
}

export async function updateGoal(
	ctx: UserContext,
	id: string,
	patch: Partial<GoalInput>
): Promise<void> {
	await db
		.update(goals)
		.set(patch)
		.where(owned(ctx, goals, eq(goals.id, id)));
}

/** Distinct life areas the user has used, for the form's suggestions. */
export async function listAreas(ctx: UserContext): Promise<string[]> {
	const rows = await db
		.selectDistinct({ area: goals.area })
		.from(goals)
		.where(owned(ctx, goals, isNotNull(goals.area)))
		.orderBy(asc(goals.area));
	return rows.map((r) => r.area!);
}

/**
 * Swaps an active goal with its neighbour in the same life area and renumbers all active goals,
 * so the dashboard order stays stable after the swap.
 */
export async function moveGoal(ctx: UserContext, id: string, dir: 'up' | 'down'): Promise<void> {
	const list = await listGoals(ctx);
	const i = list.findIndex((g) => g.id === id);
	if (i < 0) return;
	const step = dir === 'up' ? -1 : 1;
	let j = i + step;
	while (j >= 0 && j < list.length && list[j].area !== list[i].area) j += step;
	if (j < 0 || j >= list.length) return;
	[list[i], list[j]] = [list[j], list[i]];
	await db.transaction(async (tx) => {
		for (const [n, g] of list.entries()) {
			if (g.sortOrder !== n)
				await tx
					.update(goals)
					.set({ sortOrder: n })
					.where(owned(ctx, goals, eq(goals.id, g.id)));
		}
	});
}

export async function setGoalStatus(
	ctx: UserContext,
	id: string,
	status: GoalStatus
): Promise<void> {
	await db
		.update(goals)
		.set({ status, completedAt: status === 'active' ? null : new Date() })
		.where(owned(ctx, goals, eq(goals.id, id)));
}

export async function deleteGoal(ctx: UserContext, id: string): Promise<void> {
	await db.delete(goals).where(owned(ctx, goals, eq(goals.id, id)));
}

async function requireGoal(ctx: UserContext, goalId: string): Promise<void> {
	if (!(await getGoal(ctx, goalId))) throw new NotFoundError('goal');
}

// --- phases ---

export async function listPhases(ctx: UserContext, goalId: string): Promise<Phase[]> {
	return db
		.select()
		.from(goalPhases)
		.where(owned(ctx, goalPhases, eq(goalPhases.goalId, goalId)))
		.orderBy(asc(goalPhases.sortOrder), asc(goalPhases.dueDate));
}

export async function addPhase(
	ctx: UserContext,
	goalId: string,
	input: { title: string; startDate?: string | null; dueDate: string }
): Promise<void> {
	await requireGoal(ctx, goalId);
	const existing = await listPhases(ctx, goalId);
	await db
		.insert(goalPhases)
		.values(withOwner(ctx, { ...input, goalId, sortOrder: existing.length }));
}

export async function setPhaseCompleted(
	ctx: UserContext,
	phaseId: string,
	completed: boolean
): Promise<void> {
	await db
		.update(goalPhases)
		.set({ completedAt: completed ? new Date() : null })
		.where(owned(ctx, goalPhases, eq(goalPhases.id, phaseId)));
}

export async function updatePhase(
	ctx: UserContext,
	phaseId: string,
	patch: { title: string; startDate: string | null; dueDate: string }
): Promise<void> {
	await db
		.update(goalPhases)
		.set(patch)
		.where(owned(ctx, goalPhases, eq(goalPhases.id, phaseId)));
}

export async function deletePhase(ctx: UserContext, phaseId: string): Promise<void> {
	await db.delete(goalPhases).where(owned(ctx, goalPhases, eq(goalPhases.id, phaseId)));
}

// --- notes ---

export async function listNotes(ctx: UserContext, goalId: string): Promise<Note[]> {
	return db
		.select()
		.from(goalNotes)
		.where(owned(ctx, goalNotes, eq(goalNotes.goalId, goalId)))
		.orderBy(desc(goalNotes.createdAt));
}

export async function addNote(ctx: UserContext, goalId: string, body: string): Promise<void> {
	await requireGoal(ctx, goalId);
	await db.insert(goalNotes).values(withOwner(ctx, { goalId, body }));
}

export async function latestNoteAt(ctx: UserContext, goalId: string): Promise<Date | null> {
	const [n] = await db
		.select({ at: goalNotes.createdAt })
		.from(goalNotes)
		.where(and(owned(ctx, goalNotes), eq(goalNotes.goalId, goalId)))
		.orderBy(desc(goalNotes.createdAt))
		.limit(1);
	return n?.at ?? null;
}
