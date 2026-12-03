import { beforeAll, describe, expect, it } from 'vitest';
import { createIntegration } from './integrations';
import {
	createCustomMetric,
	ensureCatalogMetric,
	importEntries,
	listEntries,
	listMetrics,
	setMetricHidden
} from './metrics';
import { NotFoundError } from './scope';
import { createUser } from './users';

let A: { userId: string };
let B: { userId: string };

beforeAll(async () => {
	const s = Date.now();
	A = { userId: (await createUser({ email: `mh-a-${s}@t.dev`, password: 'passw0rd-A!' })).id };
	B = { userId: (await createUser({ email: `mh-b-${s}@t.dev`, password: 'passw0rd-B!' })).id };
});

const hiddenOf = async (ctx: { userId: string }) =>
	Object.fromEntries((await listMetrics(ctx)).map((x) => [x.catalogKey ?? x.name, x.hidden]));

describe('hiding metrics', () => {
	it('hides and shows a metric; synced entries keep arriving while hidden', async () => {
		const steps = await ensureCatalogMetric(A, 'activity.steps', { metric: 'Steps' });
		expect(steps.hidden).toBe(false);
		await setMetricHidden(A, steps.id, true);
		expect((await hiddenOf(A))['activity.steps']).toBe(true);

		const source = await createIntegration(A, {
			providerId: 'pull',
			label: 'p',
			authType: 'none',
			syncIntervalMin: 120
		});
		const at = new Date('2026-11-02T11:00:00Z');
		await importEntries(
			A,
			source,
			[{ catalogKey: 'activity.steps', measuredAt: at, value: 9000 }],
			() => ({
				metric: 'Steps'
			})
		);
		// The importer reuses the hidden metric instead of creating a visible one.
		expect((await listMetrics(A)).filter((x) => x.catalogKey === 'activity.steps')).toHaveLength(1);
		expect(await listEntries(A, steps.id)).toHaveLength(1);
		expect((await hiddenOf(A))['activity.steps']).toBe(true);

		await setMetricHidden(A, steps.id, false);
		expect((await hiddenOf(A))['activity.steps']).toBe(false);
	});

	it('hides blood pressure as one group', async () => {
		const names = { metric: 'x', group: 'Blood pressure' };
		const sys = await ensureCatalogMetric(A, 'bp.systolic', names);
		await ensureCatalogMetric(A, 'bp.diastolic', names);
		const custom = await createCustomMetric(A, { name: 'Push-ups', unit: '' });
		await setMetricHidden(A, sys.id, true);
		const h = await hiddenOf(A);
		expect([h['bp.systolic'], h['bp.diastolic'], h['Push-ups']]).toEqual([true, true, false]);
		expect(custom.hidden).toBe(false);
	});

	it("another user cannot hide someone's metric", async () => {
		const [m] = (await listMetrics(A)).filter((x) => x.name === 'Push-ups');
		await expect(setMetricHidden(B, m.id, true)).rejects.toBeInstanceOf(NotFoundError);
		expect((await hiddenOf(A))['Push-ups']).toBe(false);
	});
});
