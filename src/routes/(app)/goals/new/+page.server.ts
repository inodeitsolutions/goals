import { fail, redirect } from '@sveltejs/kit';
import { newGoalSchema } from '../../../../lib/server/goal-form';
import { createGoal, listAreas } from '../../../../lib/server/repos/goals';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => ({
	areas: await listAreas({ userId: locals.user!.id })
});

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const raw = Object.fromEntries(await request.formData());
		const parsed = newGoalSchema.safeParse(raw);
		if (!parsed.success) return fail(400, { invalid: true, values: raw as Record<string, string> });
		const goal = await createGoal({ userId: locals.user!.id }, parsed.data);
		redirect(303, `/goals/${goal.id}`);
	}
};
