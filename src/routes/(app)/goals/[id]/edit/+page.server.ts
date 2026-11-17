import { error, fail, redirect } from '@sveltejs/kit';
import { goalFields } from '../../../../../lib/server/goal-form';
import { getGoal, listAreas, updateGoal } from '../../../../../lib/server/repos/goals';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const ctx = { userId: locals.user!.id };
	const goal = await getGoal(ctx, params.id);
	if (!goal) error(404);
	return { goal, areas: await listAreas(ctx) };
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		const ctx = { userId: locals.user!.id };
		const raw = Object.fromEntries(await request.formData());
		const parsed = goalFields.safeParse(raw);
		if (!parsed.success) return fail(400, { invalid: true, values: raw as Record<string, string> });
		if (!(await getGoal(ctx, params.id))) error(404);
		await updateGoal(ctx, params.id, parsed.data);
		redirect(303, `/goals/${params.id}`);
	}
};
