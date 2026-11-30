import { asc, eq } from 'drizzle-orm';
import { daysBetween } from '../../core/calendar';
import { db } from '../db';
import { dayCounters } from '../db/schema';
import { owned, withOwner, type UserContext } from './scope';

export type DayCounter = typeof dayCounters.$inferSelect;

export async function listCounters(ctx: UserContext): Promise<DayCounter[]> {
	return db
		.select()
		.from(dayCounters)
		.where(owned(ctx, dayCounters))
		.orderBy(asc(dayCounters.createdAt));
}

export async function createCounter(
	ctx: UserContext,
	input: { title: string; startDate: string }
): Promise<void> {
	await db.insert(dayCounters).values(withOwner(ctx, input));
}

/**
 * Starts the run again from `today`, keeping the finished run as the record when it was the
 * longest. Returns false when the counter is not the caller's.
 */
export async function restartCounter(
	ctx: UserContext,
	id: string,
	today: string
): Promise<boolean> {
	const where = owned(ctx, dayCounters, eq(dayCounters.id, id));
	const [c] = await db.select().from(dayCounters).where(where);
	if (!c) return false;
	const ran = Math.max(0, daysBetween(c.startDate, today));
	await db
		.update(dayCounters)
		.set({ startDate: today, bestDays: Math.max(c.bestDays, ran) })
		.where(where);
	return true;
}

export async function deleteCounter(ctx: UserContext, id: string): Promise<void> {
	await db.delete(dayCounters).where(owned(ctx, dayCounters, eq(dayCounters.id, id)));
}
