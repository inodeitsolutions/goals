import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { addDays, dateIn, previousWeekStart, weekStartOf } from '../../../lib/core/calendar';
import {
	completeReview,
	getOrCreateReview,
	getReview,
	listReviews,
	previousFocus
} from '../../../lib/server/repos/reviews';
import { NotFoundError } from '../../../lib/server/repos/scope';
import {
	buildDigests,
	saveReviewStep,
	type GoalDigest,
	type ReviewContext
} from '../../../lib/server/services/review';
import type { Actions, PageServerLoad } from './$types';

const dayRe = /^\d{4}-\d{2}-\d{2}$/;

function context(user: App.Locals['user'] & object, week: string | null): ReviewContext {
	const ws = (user.weekStart === 0 ? 0 : 1) as 0 | 1;
	const today = dateIn(user.timezone);
	const start = week && dayRe.test(week) ? weekStartOf(week, ws) : previousWeekStart(today, ws);
	return { weekStart: start, timezone: user.timezone, userWeekStart: ws, today };
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = { userId: locals.user!.id };
	const rc = context(locals.user!, url.searchParams.get('week'));
	const ws = rc.userWeekStart as 0 | 1;

	const [saved, history] = await Promise.all([getReview(ctx, rc.weekStart), listReviews(ctx, 12)]);
	const completed = saved?.review.completedAt != null;

	// A finished review is shown from its stored snapshots; an open one from live data.
	const digests: GoalDigest[] = completed
		? saved!.items.map((i) => i.snapshot as unknown as GoalDigest)
		: await buildDigests(ctx, rc);
	const focusByGoal = Object.fromEntries(
		(saved?.items ?? []).map((i) => [i.goalId, i.focus ?? ''])
	);
	const prev = completed
		? {}
		: Object.fromEntries(
				await Promise.all(
					digests.map(
						async (d) => [d.goalId, await previousFocus(ctx, d.goalId, rc.weekStart)] as const
					)
				)
			);

	return {
		weekStart: rc.weekStart,
		weekEnd: addDays(rc.weekStart, 6),
		isLastWeek: rc.weekStart === previousWeekStart(rc.today, ws),
		thisWeekStart: weekStartOf(rc.today, ws),
		completed,
		notes: saved?.review.notes ?? '',
		digests,
		focusByGoal,
		savedGoalIds: (saved?.items ?? []).map((i) => i.goalId),
		prevFocus: prev,
		history: history.map((h) => ({ weekStart: h.weekStart, completed: h.completedAt !== null }))
	};
};

export const actions: Actions = {
	saveItem: async ({ request, locals }) => {
		const ctx = { userId: locals.user!.id };
		const f = await request.formData();
		const week = String(f.get('weekStart') ?? '');
		if (!dayRe.test(week)) return fail(400, { invalid: true });
		const values: Record<string, string> = {};
		for (const [k, v] of f.entries()) if (k.startsWith('m_')) values[k.slice(2)] = String(v);
		const focus = String(f.get('focus') ?? '').trim();
		try {
			await saveReviewStep(ctx, context(locals.user!, week), {
				goalId: String(f.get('goalId') ?? ''),
				focus: focus || null,
				values
			});
		} catch (e) {
			if (e instanceof NotFoundError) return fail(404, { invalid: true });
			// Bad numbers from the form: keep the user's input, report once.
			return fail(400, { invalid: true });
		}
	},

	finish: async ({ request, locals }) => {
		const ctx = { userId: locals.user!.id };
		const f = await request.formData();
		const parsed = z
			.object({ weekStart: z.string().regex(dayRe), notes: z.string().max(4000).optional() })
			.safeParse(Object.fromEntries(f));
		if (!parsed.success) return fail(400, { invalid: true });
		const review = await getOrCreateReview(ctx, parsed.data.weekStart);
		await completeReview(ctx, review.id, parsed.data.notes?.trim() || null);
		redirect(303, `/review?week=${parsed.data.weekStart}`);
	}
};
