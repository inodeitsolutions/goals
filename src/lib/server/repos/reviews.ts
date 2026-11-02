import { and, desc, eq, lt } from 'drizzle-orm';
import { db } from '../db';
import { weeklyReviewItems, weeklyReviews } from '../db/schema';
import { getGoal } from './goals';
import { NotFoundError, owned, withOwner, type UserContext } from './scope';

export type Review = typeof weeklyReviews.$inferSelect;
export type ReviewItem = typeof weeklyReviewItems.$inferSelect;

export async function getReview(ctx: UserContext, weekStart: string) {
	const [review] = await db
		.select()
		.from(weeklyReviews)
		.where(owned(ctx, weeklyReviews, eq(weeklyReviews.weekStart, weekStart)));
	if (!review) return undefined;
	const items = await db
		.select()
		.from(weeklyReviewItems)
		.where(owned(ctx, weeklyReviewItems, eq(weeklyReviewItems.reviewId, review.id)));
	return { review, items };
}

export async function getOrCreateReview(ctx: UserContext, weekStart: string): Promise<Review> {
	const existing = await getReview(ctx, weekStart);
	if (existing) return existing.review;
	// The (user, week) unique index makes a concurrent double insert harmless.
	await db
		.insert(weeklyReviews)
		.values(withOwner(ctx, { weekStart }))
		.onDuplicateKeyUpdate({ set: { weekStart } });
	return (await getReview(ctx, weekStart))!.review;
}

/** One saved row per (review, goal): re-saving a step replaces it. */
export async function saveReviewItem(
	ctx: UserContext,
	reviewId: string,
	goalId: string,
	data: { snapshot: Record<string, unknown>; focus: string | null }
): Promise<void> {
	if (!(await getGoal(ctx, goalId))) throw new NotFoundError('goal');
	const [review] = await db
		.select({ id: weeklyReviews.id })
		.from(weeklyReviews)
		.where(owned(ctx, weeklyReviews, eq(weeklyReviews.id, reviewId)));
	if (!review) throw new NotFoundError('review');
	await db
		.insert(weeklyReviewItems)
		.values(withOwner(ctx, { reviewId, goalId, ...data }))
		.onDuplicateKeyUpdate({ set: { snapshot: data.snapshot, focus: data.focus } });
}

export async function completeReview(
	ctx: UserContext,
	reviewId: string,
	notes: string | null
): Promise<void> {
	await db
		.update(weeklyReviews)
		.set({ completedAt: new Date(), notes })
		.where(owned(ctx, weeklyReviews, eq(weeklyReviews.id, reviewId)));
}

export async function listReviews(ctx: UserContext, limit = 26): Promise<Review[]> {
	return db
		.select()
		.from(weeklyReviews)
		.where(owned(ctx, weeklyReviews))
		.orderBy(desc(weeklyReviews.weekStart))
		.limit(limit);
}

/** The focus written for a goal in the most recent earlier review (shown as a reminder). */
export async function previousFocus(
	ctx: UserContext,
	goalId: string,
	beforeWeekStart: string
): Promise<{ weekStart: string; focus: string } | null> {
	const rows = await db
		.select({ weekStart: weeklyReviews.weekStart, focus: weeklyReviewItems.focus })
		.from(weeklyReviewItems)
		.innerJoin(weeklyReviews, eq(weeklyReviews.id, weeklyReviewItems.reviewId))
		.where(
			and(
				owned(ctx, weeklyReviewItems),
				eq(weeklyReviewItems.goalId, goalId),
				lt(weeklyReviews.weekStart, beforeWeekStart)
			)
		)
		.orderBy(desc(weeklyReviews.weekStart))
		.limit(5);
	const hit = rows.find((r) => r.focus && r.focus.trim());
	return hit ? { weekStart: hit.weekStart, focus: hit.focus! } : null;
}
