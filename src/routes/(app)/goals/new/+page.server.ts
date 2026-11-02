import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { createGoal } from '../../../../lib/server/repos/goals';
import type { Actions } from './$types';

const day = z.preprocess((v) => (v === '' || v == null ? null : v), z.iso.date().nullable());
const text = z.preprocess(
	(v) => (v === '' || v == null ? null : String(v).trim()),
	z.string().nullable()
);

const goalSchema = z.object({
	type: z.enum(['metric', 'project', 'area']),
	title: z.string().trim().min(1).max(255),
	description: text,
	why: text,
	startDate: day,
	targetDate: day,
	inactivityDays: z.coerce.number().int().min(1).max(365).default(7)
});

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const raw = Object.fromEntries(await request.formData());
		const parsed = goalSchema.safeParse(raw);
		if (!parsed.success) return fail(400, { invalid: true, values: raw as Record<string, string> });
		const goal = await createGoal({ userId: locals.user!.id }, parsed.data);
		redirect(303, `/goals/${goal.id}`);
	}
};
