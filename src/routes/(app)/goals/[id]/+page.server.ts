import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import {
	addNote,
	addPhase,
	deleteGoal,
	deletePhase,
	getGoal,
	listNotes,
	setGoalStatus,
	setPhaseCompleted
} from '../../../../lib/server/repos/goals';
import { linkMetricToGoal, listMetrics, unlinkMetric } from '../../../../lib/server/repos/metrics';
import { NotFoundError } from '../../../../lib/server/repos/scope';
import { summarizeGoal } from '../../../../lib/server/services/goal-summary';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const ctx = { userId: locals.user!.id };
	const goal = await getGoal(ctx, params.id);
	if (!goal) error(404);
	const [summary, notes, allMetrics] = await Promise.all([
		summarizeGoal(ctx, goal),
		listNotes(ctx, goal.id),
		listMetrics(ctx)
	]);
	const linked = new Set(summary.metrics.map((x) => x.metric.id));
	return {
		summary,
		notes,
		linkable: allMetrics
			.filter((x) => !linked.has(x.id))
			.map((x) => ({
				id: x.id,
				name: x.name,
				catalogKey: x.catalogKey,
				unit: x.unit
			}))
	};
};

const num = z.coerce.number().finite();
const day = z.preprocess((v) => (v === '' || v == null ? null : v), z.iso.date().nullable());

export const actions: Actions = {
	status: async ({ request, locals, params }) => {
		const s = z
			.enum(['active', 'completed', 'abandoned'])
			.parse((await request.formData()).get('status'));
		await setGoalStatus({ userId: locals.user!.id }, params.id, s);
		if (s !== 'active') redirect(303, '/archive');
	},
	delete: async ({ locals, params }) => {
		await deleteGoal({ userId: locals.user!.id }, params.id);
		redirect(303, '/');
	},
	note: async ({ request, locals, params }) => {
		const body = String((await request.formData()).get('body') ?? '').trim();
		if (!body) return fail(400, { noteInvalid: true });
		await addNote({ userId: locals.user!.id }, params.id, body);
	},
	phase: async ({ request, locals, params }) => {
		const parsed = z
			.object({ title: z.string().trim().min(1).max(255), startDate: day, dueDate: z.iso.date() })
			.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { phaseInvalid: true });
		await addPhase({ userId: locals.user!.id }, params.id, parsed.data);
	},
	phaseToggle: async ({ request, locals }) => {
		const f = await request.formData();
		await setPhaseCompleted(
			{ userId: locals.user!.id },
			String(f.get('id')),
			f.get('done') === '1'
		);
	},
	phaseDelete: async ({ request, locals }) => {
		await deletePhase({ userId: locals.user!.id }, String((await request.formData()).get('id')));
	},
	link: async ({ request, locals, params }) => {
		const parsed = z
			.object({
				metricId: z.string().length(26),
				startValue: num,
				targetValue: num,
				direction: z.enum(['up', 'down']),
				targetDate: day
			})
			.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { linkInvalid: true });
		try {
			await linkMetricToGoal({ userId: locals.user!.id }, { goalId: params.id, ...parsed.data });
		} catch (e) {
			if (e instanceof NotFoundError) return fail(404, { linkInvalid: true });
			throw e;
		}
	},
	unlink: async ({ request, locals }) => {
		await unlinkMetric({ userId: locals.user!.id }, String((await request.formData()).get('id')));
	}
};
