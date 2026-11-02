import { dateIn } from '../../../lib/core/calendar';
import { listGoals } from '../../../lib/server/repos/goals';
import { buildBoardTasks } from '../../../lib/server/services/board';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = { userId: locals.user!.id };
	const { timezone, weekStart } = locals.user!;
	const goals = await listGoals(ctx);
	const wanted = url.searchParams.get('goal');
	// Only filter by a goal the user actually owns (ignore anything else).
	const goalId = goals.find((g) => g.id === wanted)?.id;
	return {
		tasks: await buildBoardTasks(ctx, { timezone, goalId }),
		goals: goals.map((g) => ({ id: g.id, title: g.title })),
		goalId: goalId ?? '',
		today: dateIn(timezone),
		weekStart: (weekStart === 0 ? 0 : 1) as 0 | 1
	};
};
