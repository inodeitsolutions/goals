import { buildAlerts } from '../../lib/core/alerts';
import { dateIn } from '../../lib/core/calendar';
import { listGoals } from '../../lib/server/repos/goals';
import { summarizeGoal } from '../../lib/server/services/goal-summary';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const ctx = { userId: locals.user!.id };
	const goals = await listGoals(ctx);
	const opts = { timezone: locals.user!.timezone, weekStart: locals.user!.weekStart };
	const cards = await Promise.all(goals.map((g) => summarizeGoal(ctx, g, opts)));
	const today = dateIn(locals.user!.timezone);
	// Cards only need counts, not every task.
	return {
		alerts: buildAlerts(cards, today).slice(0, 8),
		cards: cards.map((c) => ({
			...c,
			openCount: c.openTasks.length,
			completedCount: c.completedTasks.length,
			openTasks: [],
			completedTasks: []
		}))
	};
};
