import { buildAlerts } from '../../lib/core/alerts';
import { dateIn, previousWeekStart } from '../../lib/core/calendar';
import { z } from 'zod';
import { listGoals, moveGoal } from '../../lib/server/repos/goals';
import { counterActions } from '../../lib/server/counter-form';
import { getReview } from '../../lib/server/repos/reviews';
import { counterViews } from '../../lib/server/services/counters';
import { summarizeGoal } from '../../lib/server/services/goal-summary';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const ctx = { userId: locals.user!.id };
	const goals = await listGoals(ctx);
	const opts = { timezone: locals.user!.timezone, weekStart: locals.user!.weekStart };
	const cards = await Promise.all(goals.map((g) => summarizeGoal(ctx, g, opts)));
	const today = dateIn(locals.user!.timezone);
	const lastWeek = previousWeekStart(today, locals.user!.weekStart === 0 ? 0 : 1);
	const lastReview = await getReview(ctx, lastWeek);
	// Nudge only when there is something to review and last week's review is not finished.
	const reviewDue = goals.length > 0 && !lastReview?.review.completedAt;
	// Cards only need counts, not every task.
	return {
		today,
		counters: await counterViews(ctx, today),
		alerts: buildAlerts(cards, today).slice(0, 8),
		reviewDue,
		cards: cards.map((c) => ({
			...c,
			openCount: c.openTasks.length,
			completedCount: c.completedTasks.length,
			openTasks: [],
			completedTasks: []
		}))
	};
};

export const actions: Actions = {
	...counterActions,
	move: async ({ request, locals }) => {
		const f = await request.formData();
		const dir = z.enum(['up', 'down']).parse(f.get('dir'));
		await moveGoal({ userId: locals.user!.id }, String(f.get('id') ?? ''), dir);
	}
};
