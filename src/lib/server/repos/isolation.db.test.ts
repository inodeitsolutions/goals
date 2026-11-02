import { beforeAll, describe, expect, it } from 'vitest';
import { createUser } from './users';
import {
	addNote,
	addPhase,
	createGoal,
	deleteGoal,
	getGoal,
	listGoals,
	listNotes,
	listPhases,
	updateGoal
} from './goals';
import {
	addEntry,
	createCustomMetric,
	ensureCatalogMetric,
	getMetric,
	latestEntry,
	linkMetricToGoal,
	listEntries,
	listGoalMetrics,
	listMetrics
} from './metrics';
import { listIntegrations } from './integrations';
import { NotFoundError, type UserContext } from './scope';

let A: UserContext;
let B: UserContext;
let goalA: string;
let metricA: string;

beforeAll(async () => {
	const stamp = Date.now();
	A = { userId: (await createUser({ email: `a-${stamp}@test.dev`, password: 'passw0rd-A!' })).id };
	B = { userId: (await createUser({ email: `b-${stamp}@test.dev`, password: 'passw0rd-B!' })).id };

	const g = await createGoal(A, { type: 'metric', title: 'A goal' });
	goalA = g.id;
	const m = await createCustomMetric(A, { name: 'A metric', unit: 'kg' });
	metricA = m.id;
	await addEntry(A, { metricId: metricA, value: 91.5 });
	await addNote(A, goalA, 'secret');
	await addPhase(A, goalA, { title: 'phase', dueDate: '2026-06-01' });
	await linkMetricToGoal(A, {
		goalId: goalA,
		metricId: metricA,
		startValue: 92,
		targetValue: 85,
		direction: 'down'
	});
});

describe('user isolation: B never sees or touches A', () => {
	it('reads return nothing for B', async () => {
		expect(await listGoals(B, { statuses: ['active', 'completed', 'abandoned'] })).toEqual([]);
		expect(await getGoal(B, goalA)).toBeUndefined();
		expect(await listMetrics(B)).toEqual([]);
		expect(await getMetric(B, metricA)).toBeUndefined();
		expect(await listEntries(B, metricA)).toEqual([]);
		expect(await latestEntry(B, metricA)).toBeUndefined();
		expect(await listNotes(B, goalA)).toEqual([]);
		expect(await listPhases(B, goalA)).toEqual([]);
		expect(await listGoalMetrics(B, goalA)).toEqual([]);
	});

	it('B only has their own local integration', async () => {
		const mine = await listIntegrations(B);
		expect(mine.every((i) => i.userId === B.userId)).toBe(true);
		expect(mine).toHaveLength(1);
	});

	it('writes by B on A ids are rejected or have no effect', async () => {
		await updateGoal(B, goalA, { title: 'hacked' });
		await deleteGoal(B, goalA);
		const still = await getGoal(A, goalA);
		expect(still?.title).toBe('A goal');

		await expect(addNote(B, goalA, 'x')).rejects.toBeInstanceOf(NotFoundError);
		await expect(addPhase(B, goalA, { title: 'x', dueDate: '2026-01-01' })).rejects.toBeInstanceOf(
			NotFoundError
		);
		await expect(addEntry(B, { metricId: metricA, value: 1 })).rejects.toBeInstanceOf(
			NotFoundError
		);
	});

	it("B cannot attach A's metric to B's goal (or the reverse)", async () => {
		const goalB = await createGoal(B, { type: 'metric', title: 'B goal' });
		const metricB = await createCustomMetric(B, { name: 'B metric', unit: 'kg' });
		const base = { startValue: 1, targetValue: 2, direction: 'up' as const };
		await expect(
			linkMetricToGoal(B, { goalId: goalB.id, metricId: metricA, ...base })
		).rejects.toBeInstanceOf(NotFoundError);
		await expect(
			linkMetricToGoal(B, { goalId: goalA, metricId: metricB.id, ...base })
		).rejects.toBeInstanceOf(NotFoundError);
	});

	it('catalog metrics are per user', async () => {
		const a = await ensureCatalogMetric(A, 'body.weight', { metric: 'Weight' });
		const b = await ensureCatalogMetric(B, 'body.weight', { metric: 'Weight' });
		expect(a.id).not.toBe(b.id);
		expect(a.userId).toBe(A.userId);
		expect(b.userId).toBe(B.userId);
	});
});

describe('database conventions', () => {
	it('every table is InnoDB utf8mb4_unicode_ci', async () => {
		const { pool } = await import('../db');
		const [rows] = await pool.query(
			"SELECT table_name AS t, engine AS e, table_collation AS c FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'"
		);
		const bad = (rows as { t: string; e: string; c: string }[]).filter(
			(r) => r.e !== 'InnoDB' || r.c !== 'utf8mb4_unicode_ci'
		);
		expect(bad).toEqual([]);
	});

	it('stores metric values as exact decimals', async () => {
		const [e] = await listEntries(A, metricA);
		expect(e.value).toBe('91.5000');
	});
});

describe('bulk import', () => {
	const names = (k: string) => ({ metric: k, group: 'BP' });
	const rows = [
		{ catalogKey: 'body.weight', measuredAt: new Date('2026-01-01T07:00:00Z'), value: 100.4 },
		{ catalogKey: 'body.weight', measuredAt: new Date('2026-01-02T07:00:00Z'), value: 100.1 },
		{
			catalogKey: 'bp.systolic',
			measuredAt: new Date('2026-01-02T07:00:00Z'),
			value: 130,
			note: 'range'
		}
	];

	it('is idempotent and updates changed values', async () => {
		const { importEntries } = await import('./metrics');
		const { createIntegration } = await import('./integrations');
		const id = await createIntegration(A, {
			providerId: 'garmin-csv',
			label: 'g',
			authType: 'none'
		});

		expect(await importEntries(A, id, rows, names)).toEqual({
			inserted: 3,
			updated: 0,
			unchanged: 0
		});
		expect(await importEntries(A, id, rows, names)).toEqual({
			inserted: 0,
			updated: 0,
			unchanged: 3
		});
		const changed = [{ ...rows[0], value: 100.9 }, rows[1]];
		expect(await importEntries(A, id, changed, names)).toEqual({
			inserted: 0,
			updated: 1,
			unchanged: 1
		});

		const weight = (await listMetrics(A)).find((m) => m.catalogKey === 'body.weight')!;
		const stored = (await listEntries(A, weight.id)).filter((e) => e.integrationId === id);
		expect(stored.map((e) => e.value)).toEqual(['100.9000', '100.1000']);
	});

	it("B cannot import into A's integration or see imported data", async () => {
		const { importEntries } = await import('./metrics');
		const { listIntegrations } = await import('./integrations');
		const aGarmin = (await listIntegrations(A)).find((i) => i.providerId === 'garmin-csv')!;
		await expect(importEntries(B, aGarmin.id, rows, names)).rejects.toBeInstanceOf(NotFoundError);
		expect(
			(await listMetrics(B)).filter((m) => m.catalogKey === 'body.weight').length
		).toBeLessThanOrEqual(1);
		for (const m of await listMetrics(B)) expect(await listEntries(B, m.id)).toEqual([]);
	});

	it('removing an integration deletes only its entries; local cannot be removed', async () => {
		const { deleteIntegration, listIntegrations, getLocalIntegration } =
			await import('./integrations');
		const local = (await getLocalIntegration(A))!;
		await deleteIntegration(A, local.id);
		expect(await getLocalIntegration(A)).toBeDefined();
		const g = (await listIntegrations(A)).find((i) => i.providerId === 'garmin-csv')!;
		await deleteIntegration(B, g.id); // wrong owner: no effect
		expect((await listIntegrations(A)).some((i) => i.id === g.id)).toBe(true);
		await deleteIntegration(A, g.id);
		expect((await listIntegrations(A)).some((i) => i.id === g.id)).toBe(false);
		const weight = (await listMetrics(A)).find((m) => m.catalogKey === 'body.weight')!;
		expect((await listEntries(A, weight.id)).filter((e) => e.integrationId === g.id)).toEqual([]);
	});
});
