import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import * as messages from '#lib/paraglide/messages.js';
import { METRIC_CATALOG } from '../../../lib/core/metric-catalog';
import { catalogLabel } from '../../../lib/metric-labels';
import {
	createCustomMetric,
	ensureCatalogMetric,
	latestEntries,
	listMetrics,
	setMetricHidden
} from '../../../lib/server/repos/metrics';
import type { Actions, PageServerLoad } from './$types';

const label = (key: string) => catalogLabel(key);

export const load: PageServerLoad = async ({ locals }) => {
	const ctx = { userId: locals.user!.id };
	const metrics = await listMetrics(ctx);
	const latest = await latestEntries(
		ctx,
		metrics.map((x) => x.id)
	);
	const have = new Set(metrics.map((x) => x.catalogKey));
	return {
		hidden: metrics
			.filter((x) => x.hidden)
			.map((x) => ({ id: x.id, name: x.name, catalogKey: x.catalogKey })),
		metrics: metrics
			.filter((x) => !x.hidden)
			.map((x) => ({
				id: x.id,
				name: x.name,
				catalogKey: x.catalogKey,
				unit: x.unit,
				decimals: x.decimals,
				groupId: x.groupId,
				latest: latest.get(x.id)
					? { value: Number(latest.get(x.id)!.value), at: latest.get(x.id)!.measuredAt }
					: null
			})),
		// `bp` is offered as one combined option that creates all three blood-pressure metrics.
		catalog: METRIC_CATALOG.filter((c) => !have.has(c.key) && !c.group).map((c) => ({
			key: c.key,
			unit: c.unit
		})),
		canAddBp: !have.has('bp.systolic') || !have.has('bp.diastolic') || !have.has('bp.pulse')
	};
};

const custom = z.object({
	name: z.string().trim().min(1).max(255),
	unit: z.string().trim().max(32).default(''),
	decimals: z.coerce.number().int().min(0).max(4).default(1)
});

export const actions: Actions = {
	catalog: async ({ request, locals }) => {
		const ctx = { userId: locals.user!.id };
		const key = String((await request.formData()).get('key') ?? '');
		if (key === 'group:bp') {
			for (const k of ['bp.systolic', 'bp.diastolic', 'bp.pulse']) {
				await ensureCatalogMetric(ctx, k, { metric: label(k), group: messages.group_bp() });
			}
			return;
		}
		const entry = METRIC_CATALOG.find((c) => c.key === key);
		if (!entry) return fail(400, { invalid: true });
		await ensureCatalogMetric(ctx, key, { metric: label(key) });
	},
	show: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		try {
			await setMetricHidden({ userId: locals.user!.id }, id, false);
		} catch {
			return fail(404, { invalid: true });
		}
	},
	custom: async ({ request, locals }) => {
		const parsed = custom.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { invalid: true });
		await createCustomMetric({ userId: locals.user!.id }, parsed.data);
	}
};
