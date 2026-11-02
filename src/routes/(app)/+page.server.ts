import { listGoals } from '../../lib/server/repos/goals';
import { summarizeGoal } from '../../lib/server/services/goal-summary';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const ctx = { userId: locals.user!.id };
	const goals = await listGoals(ctx);
	const opts = { timezone: locals.user!.timezone, weekStart: locals.user!.weekStart };
	const cards = await Promise.all(goals.map((g) => summarizeGoal(ctx, g, opts)));
	// Cards only need counts, not every task.
	return {
		cards: cards.map((c) => ({
			...c,
			openCount: c.openTasks.length,
			completedCount: c.completedTasks.length,
			openTasks: [],
			completedTasks: []
		}))
	};
};
