import { fail } from '@sveltejs/kit';
import {
	addEntry,
	latestEntries,
	listGroups,
	listMetrics
} from '../../../lib/server/repos/metrics';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const ctx = { userId: locals.user!.id };
	const [all, groups] = await Promise.all([listMetrics(ctx), listGroups(ctx)]);
	const metrics = all.filter((x) => !x.hidden);
	const latest = await latestEntries(
		ctx,
		metrics.map((x) => x.id)
	);
	const item = (x: (typeof metrics)[number]) => ({
		id: x.id,
		name: x.name,
		catalogKey: x.catalogKey,
		unit: x.unit,
		decimals: x.decimals,
		last: latest.get(x.id) ? Number(latest.get(x.id)!.value) : null,
		lastAt: latest.get(x.id)?.measuredAt.getTime() ?? 0
	});
	const targets = [
		...groups.map((g) => ({
			key: `g:${g.id}`,
			name: g.catalogGroup === 'bp' ? null : g.name, // bp is localized in the UI
			group: g.catalogGroup,
			metrics: metrics.filter((x) => x.groupId === g.id).map(item)
		})),
		...metrics
			.filter((x) => !x.groupId)
			.map((x) => ({ key: `m:${x.id}`, name: null, group: null, metrics: [item(x)] }))
	].filter((t) => t.metrics.length > 0);
	// Most recently used first, so the thing you log daily is at the top.
	targets.sort(
		(a, b) =>
			Math.max(...b.metrics.map((x) => x.lastAt)) - Math.max(...a.metrics.map((x) => x.lastAt))
	);
	return { targets };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const ctx = { userId: locals.user!.id };
		const form = await request.formData();
		const now = new Date();
		let saved = 0;
		for (const [k, v] of form.entries()) {
			if (!k.startsWith('m_') || String(v).trim() === '') continue;
			try {
				await addEntry(ctx, { metricId: k.slice(2), value: String(v), measuredAt: now });
				saved++;
			} catch {
				return fail(400, { invalid: true });
			}
		}
		return { saved };
	}
};
