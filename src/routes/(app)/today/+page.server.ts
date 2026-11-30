import { fail } from '@sveltejs/kit';
import { buildToday } from '../../../lib/server/services/today';
import { parseEstimate, parseHabitCheck, parseReschedule } from '../../../lib/server/task-form';
import { counterActions } from '../../../lib/server/counter-form';
import { setCheckin } from '../../../lib/server/repos/habits';
import { getForecast } from '../../../lib/server/weather';
import { dateIn } from '../../../lib/core/calendar';
import {
	completeTask,
	estimateTask,
	rescheduleTask
} from '../../../lib/server/services/task-actions';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const user = locals.user!;
	const [today, weather] = await Promise.all([
		buildToday({ userId: user.id }, user),
		user.weatherLat !== null && user.weatherLon !== null
			? getForecast({ lat: user.weatherLat, lon: user.weatherLon, timezone: user.timezone })
			: null
	]);
	return { ...today, weather, weatherPlace: user.weatherPlace };
};

export const actions: Actions = {
	...counterActions,
	estimate: async ({ request, locals }) => {
		const parsed = parseEstimate(await request.formData());
		if (!parsed) return fail(400, { taskError: 'failed' as const });
		const r = await estimateTask({ userId: locals.user!.id }, parsed.id, parsed.minutes);
		if (!r.ok) return fail(400, { taskError: r.error });
	},
	habit: async ({ request, locals }) => {
		const parsed = parseHabitCheck(await request.formData(), dateIn(locals.user!.timezone));
		const ok =
			parsed &&
			(await setCheckin({ userId: locals.user!.id }, parsed.goalId, parsed.day, parsed.done));
		if (!ok) return fail(400, { habitInvalid: true });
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
