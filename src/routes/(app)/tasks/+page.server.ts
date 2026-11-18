import { dateIn } from '../../../lib/core/calendar';
import { listGoals } from '../../../lib/server/repos/goals';
import { buildBoardTasks } from '../../../lib/server/services/board';
import { fail } from '@sveltejs/kit';
import { parseEstimate, parseReschedule } from '../../../lib/server/task-form';
import {
	completeTask,
	estimateTask,
	rescheduleTask
} from '../../../lib/server/services/task-actions';
import type { Actions, PageServerLoad } from './$types';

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
		weekStart: (weekStart === 0 ? 0 : 1) as 0 | 1,
		capacity: {
			weekdayMin: locals.user!.capacityWeekdayMin,
			weekendMin: locals.user!.capacityWeekendMin
		}
	};
};

export const actions: Actions = {
	estimate: async ({ request, locals }) => {
		const parsed = parseEstimate(await request.formData());
		if (!parsed) return fail(400, { taskError: 'failed' as const });
		const r = await estimateTask({ userId: locals.user!.id }, parsed.id, parsed.minutes);
		if (!r.ok) return fail(400, { taskError: r.error });
	},
	reschedule: async ({ request, locals }) => {
		const parsed = parseReschedule(await request.formData());
		if (!parsed) return fail(400, { taskError: 'failed' as const });
		const r = await rescheduleTask({ userId: locals.user!.id }, parsed.id, parsed.dueDate);
		if (!r.ok) return fail(400, { taskError: r.error });
	},
	complete: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const r = await completeTask({ userId: locals.user!.id }, id);
		if (!r.ok) return fail(400, { taskError: r.error });
	}
};
