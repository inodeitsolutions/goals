import { fail } from '@sveltejs/kit';
import { buildToday } from '../../../lib/server/services/today';
import { completeTask } from '../../../lib/server/services/task-actions';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) =>
	buildToday({ userId: locals.user!.id }, locals.user!);

export const actions: Actions = {
	complete: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const r = await completeTask({ userId: locals.user!.id }, id);
		if (!r.ok) return fail(400, { taskError: r.error });
	}
};
