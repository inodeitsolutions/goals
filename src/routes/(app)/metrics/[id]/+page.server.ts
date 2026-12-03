import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import {
	addEntry,
	deleteEntry,
	getMetric,
	listEntries,
	listMetrics,
	setMetricHidden
} from '../../../../lib/server/repos/metrics';
import { localToUtc } from '../../../../lib/server/time';
import type { Actions, PageServerLoad } from './$types';

const YEAR_MS = 365 * 86_400_000;

export const load: PageServerLoad = async ({ locals, params }) => {
	const ctx = { userId: locals.user!.id };
	const metric = await getMetric(ctx, params.id);
	if (!metric) error(404);
	const since = new Date(Date.now() - YEAR_MS);
	// Metrics in the same group (blood pressure) share one chart.
	const siblings = metric.groupId
		? (await listMetrics(ctx)).filter((x) => x.groupId === metric.groupId)
		: [metric];
	const series = await Promise.all(
		siblings.map(async (x) => ({
			metric: { id: x.id, name: x.name, catalogKey: x.catalogKey },
			points: (await listEntries(ctx, x.id, { since })).map((e) => ({
				t: e.measuredAt.getTime(),
				v: Number(e.value)
			}))
		}))
	);
	const entries = (await listEntries(ctx, metric.id)).reverse().slice(0, 200);
	return {
		metric: {
			id: metric.id,
			name: metric.name,
			catalogKey: metric.catalogKey,
			unit: metric.unit,
			decimals: metric.decimals,
			hidden: metric.hidden
		},
		series,
		entries: entries.map((e) => ({
			id: e.id,
			value: Number(e.value),
			at: e.measuredAt,
			note: e.note
		}))
	};
};

const entry = z.object({
	value: z.string().min(1),
	note: z.string().trim().max(1000).optional()
});

export const actions: Actions = {
	add: async ({ request, locals, params }) => {
		const form = await request.formData();
		const parsed = entry.safeParse(Object.fromEntries(form));
		if (!parsed.success) return fail(400, { invalid: true });
		// datetime-local has no zone: interpret it in the user's time zone.
		const when = String(form.get('when') ?? '');
		const measuredAt = when ? localToUtc(when, locals.user!.timezone) : new Date();
		try {
			await addEntry(
				{ userId: locals.user!.id },
				{
					metricId: params.id,
					value: parsed.data.value,
					note: parsed.data.note || null,
					measuredAt
				}
			);
		} catch {
			return fail(400, { invalid: true });
		}
	},
	hide: async ({ locals, params }) => {
		await setMetricHidden({ userId: locals.user!.id }, params.id, true);
		redirect(303, '/metrics');
	},
	show: async ({ locals, params }) => {
		await setMetricHidden({ userId: locals.user!.id }, params.id, false);
	},
	delete: async ({ request, locals }) => {
		await deleteEntry({ userId: locals.user!.id }, String((await request.formData()).get('id')));
	}
};
