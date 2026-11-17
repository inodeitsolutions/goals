import { error, fail, redirect } from '@sveltejs/kit';
import { goalFields, withTarget } from '../../../../../lib/server/goal-form';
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
		const goal = await getGoal(ctx, params.id);
		if (!goal) error(404);
		const parsed = goalFields.safeParse(raw);
		const input = parsed.success ? withTarget(goal.type, parsed.data) : null;
		if (!input) return fail(400, { invalid: true, values: raw as Record<string, string> });
		await updateGoal(ctx, params.id, input);
		redirect(303, `/goals/${params.id}`);
	}
};
