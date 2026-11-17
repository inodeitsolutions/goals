import { and, asc, desc, eq, gte } from 'drizzle-orm';
import { db } from '../db';
import { habitCheckins } from '../db/schema';
import { getGoal } from './goals';
import { owned, withOwner, type UserContext } from './scope';

/** Check-in days of a habit goal from `since` on, ascending. */
export async function listCheckins(
	ctx: UserContext,
	goalId: string,
	since: string
): Promise<string[]> {
	const rows = await db
		.select({ day: habitCheckins.day })
		.from(habitCheckins)
		.where(
			owned(
				ctx,
				habitCheckins,
				and(eq(habitCheckins.goalId, goalId), gte(habitCheckins.day, since))
			)
		)
		.orderBy(asc(habitCheckins.day));
	return rows.map((r) => r.day);
}

export async function lastCheckin(ctx: UserContext, goalId: string): Promise<string | null> {
	const [r] = await db
		.select({ day: habitCheckins.day })
		.from(habitCheckins)
		.where(owned(ctx, habitCheckins, eq(habitCheckins.goalId, goalId)))
		.orderBy(desc(habitCheckins.day))
		.limit(1);
	return r?.day ?? null;
}

/**
 * Marks a day done or not done (idempotent). Only the owner's habit goals accept check-ins;
 * returns false for anything else.
 */
export async function setCheckin(
	ctx: UserContext,
	goalId: string,
	day: string,
	done: boolean
): Promise<boolean> {
	const goal = await getGoal(ctx, goalId);
	if (goal?.type !== 'habit') return false;
	if (done)
		await db
			.insert(habitCheckins)
			.values(withOwner(ctx, { goalId, day }))
			.onDuplicateKeyUpdate({ set: { day } });
	else
		await db
			.delete(habitCheckins)
			.where(
				owned(ctx, habitCheckins, and(eq(habitCheckins.goalId, goalId), eq(habitCheckins.day, day)))
			);
	return true;
}
