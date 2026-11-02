import { listGoals } from '../../lib/server/repos/goals';
import { summarizeGoal } from '../../lib/server/services/goal-summary';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const ctx = { userId: locals.user!.id };
	const goals = await listGoals(ctx);
	return { cards: await Promise.all(goals.map((g) => summarizeGoal(ctx, g))) };
};
