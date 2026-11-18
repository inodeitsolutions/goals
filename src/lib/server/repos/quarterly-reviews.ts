import { and, desc, eq, lt } from 'drizzle-orm';
import { db } from '../db';
import { quarterlyReviewItems, quarterlyReviews } from '../db/schema';
import { getGoal } from './goals';
import { NotFoundError, owned, withOwner, type UserContext } from './scope';

export type QuarterReview = typeof quarterlyReviews.$inferSelect;

export async function getQuarterReview(ctx: UserContext, quarterStart: string) {
	const [review] = await db
		.select()
		.from(quarterlyReviews)
		.where(owned(ctx, quarterlyReviews, eq(quarterlyReviews.quarterStart, quarterStart)));
	if (!review) return undefined;
	const items = await db
		.select()
		.from(quarterlyReviewItems)
		.where(owned(ctx, quarterlyReviewItems, eq(quarterlyReviewItems.reviewId, review.id)));
	return { review, items };
}

export async function getOrCreateQuarterReview(
	ctx: UserContext,
	quarterStart: string
): Promise<QuarterReview> {
	const existing = await getQuarterReview(ctx, quarterStart);
	if (existing) return existing.review;
	// The (user, quarter) unique index makes a concurrent double insert harmless.
	await db
		.insert(quarterlyReviews)
		.values(withOwner(ctx, { quarterStart }))
		.onDuplicateKeyUpdate({ set: { quarterStart } });
	return (await getQuarterReview(ctx, quarterStart))!.review;
}

/** One saved row per (review, goal): re-saving a step replaces it. */
export async function saveQuarterItem(
	ctx: UserContext,
	reviewId: string,
	goalId: string,
	data: { snapshot: Record<string, unknown>; intention: string | null }
): Promise<void> {
	if (!(await getGoal(ctx, goalId))) throw new NotFoundError('goal');
	const [review] = await db
		.select({ id: quarterlyReviews.id })
		.from(quarterlyReviews)
		.where(owned(ctx, quarterlyReviews, eq(quarterlyReviews.id, reviewId)));
	if (!review) throw new NotFoundError('review');
	await db
		.insert(quarterlyReviewItems)
		.values(withOwner(ctx, { reviewId, goalId, ...data }))
		.onDuplicateKeyUpdate({ set: { snapshot: data.snapshot, intention: data.intention } });
}

export async function completeQuarterReview(
	ctx: UserContext,
	reviewId: string,
	notes: string | null
): Promise<void> {
	await db
		.update(quarterlyReviews)
		.set({ completedAt: new Date(), notes })
		.where(owned(ctx, quarterlyReviews, eq(quarterlyReviews.id, reviewId)));
}

export async function listQuarterReviews(ctx: UserContext, limit = 8): Promise<QuarterReview[]> {
	return db
		.select()
		.from(quarterlyReviews)
		.where(owned(ctx, quarterlyReviews))
		.orderBy(desc(quarterlyReviews.quarterStart))
		.limit(limit);
}

/** The intention written for a goal in the most recent earlier quarterly review. */
export async function previousIntention(
	ctx: UserContext,
	goalId: string,
	beforeQuarterStart: string
): Promise<{ quarterStart: string; intention: string } | null> {
	const rows = await db
		.select({
			quarterStart: quarterlyReviews.quarterStart,
			intention: quarterlyReviewItems.intention
		})
		.from(quarterlyReviewItems)
		.innerJoin(quarterlyReviews, eq(quarterlyReviews.id, quarterlyReviewItems.reviewId))
		.where(
			and(
				owned(ctx, quarterlyReviewItems),
				eq(quarterlyReviewItems.goalId, goalId),
				lt(quarterlyReviews.quarterStart, beforeQuarterStart)
			)
		)
		.orderBy(desc(quarterlyReviews.quarterStart))
		.limit(4);
	const hit = rows.find((r) => r.intention && r.intention.trim());
	return hit ? { quarterStart: hit.quarterStart, intention: hit.intention! } : null;
}
