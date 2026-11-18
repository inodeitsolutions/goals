import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { dateIn } from '../../../../lib/core/calendar';
import { previousQuarter, quarterOf } from '../../../../lib/core/quarter';
import {
	completeQuarterReview,
	getOrCreateQuarterReview,
	getQuarterReview,
	listQuarterReviews,
	previousIntention
} from '../../../../lib/server/repos/quarterly-reviews';
import { NotFoundError } from '../../../../lib/server/repos/scope';
import {
	buildQuarterDigests,
	saveQuarterStep,
	type QuarterContext,
	type QuarterDigest
} from '../../../../lib/server/services/quarter-review';
import type { Actions, PageServerLoad } from './$types';

const dayRe = /^\d{4}-\d{2}-\d{2}$/;

// Default: the last finished quarter, like the weekly review defaults to last week.
function context(user: App.Locals['user'] & object, q: string | null): QuarterContext {
	const today = dateIn(user.timezone);
	return {
		quarter: q && dayRe.test(q) ? quarterOf(q) : previousQuarter(today),
		timezone: user.timezone,
		weekStart: user.weekStart === 0 ? 0 : 1
	};
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = { userId: locals.user!.id };
	const qc = context(locals.user!, url.searchParams.get('q'));
	const today = dateIn(locals.user!.timezone);
	const [saved, history] = await Promise.all([
		getQuarterReview(ctx, qc.quarter.start),
		listQuarterReviews(ctx)
	]);
	const completed = saved?.review.completedAt != null;

	// A finished review is shown from its stored snapshots; an open one from live data.
	const digests: QuarterDigest[] = completed
		? saved!.items.map((i) => i.snapshot as unknown as QuarterDigest)
		: await buildQuarterDigests(ctx, qc);
	const prev = completed
		? {}
		: Object.fromEntries(
				await Promise.all(
					digests.map(
						async (d) =>
							[d.goalId, await previousIntention(ctx, d.goalId, qc.quarter.start)] as const
					)
				)
			);

	return {
		quarter: qc.quarter,
		lastQuarterStart: previousQuarter(today).start,
		thisQuarterStart: quarterOf(today).start,
		completed,
		notes: saved?.review.notes ?? '',
		digests,
		intentionByGoal: Object.fromEntries(
			(saved?.items ?? []).map((i) => [i.goalId, i.intention ?? ''])
		),
		savedGoalIds: (saved?.items ?? []).map((i) => i.goalId),
		prevIntention: prev,
		history: history.map((h) => ({
			quarter: quarterOf(h.quarterStart),
			completed: h.completedAt !== null
		}))
	};
};

export const actions: Actions = {
	saveItem: async ({ request, locals }) => {
		const ctx = { userId: locals.user!.id };
		const f = await request.formData();
		const q = String(f.get('quarterStart') ?? '');
		if (!dayRe.test(q)) return fail(400, { invalid: true });
		const intention = String(f.get('intention') ?? '').trim();
		if (intention.length > 4000) return fail(400, { invalid: true });
		try {
			await saveQuarterStep(ctx, context(locals.user!, q), {
				goalId: String(f.get('goalId') ?? ''),
				intention: intention || null
			});
		} catch (e) {
			if (e instanceof NotFoundError) return fail(404, { invalid: true });
			throw e;
		}
	},

	finish: async ({ request, locals }) => {
		const ctx = { userId: locals.user!.id };
		const parsed = z
			.object({ quarterStart: z.string().regex(dayRe), notes: z.string().max(4000).optional() })
			.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { invalid: true });
		const start = quarterOf(parsed.data.quarterStart).start;
		const review = await getOrCreateQuarterReview(ctx, start);
		await completeQuarterReview(ctx, review.id, parsed.data.notes?.trim() || null);
		redirect(303, `/review/quarter?q=${start}`);
	}
};
