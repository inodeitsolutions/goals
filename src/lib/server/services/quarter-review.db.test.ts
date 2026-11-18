import { beforeAll, describe, expect, it } from 'vitest';
import { quarterOf } from '../../core/quarter';
import { addPhase, createGoal, listPhases, setPhaseCompleted } from '../repos/goals';
import { setCheckin } from '../repos/habits';
import { createIntegration } from '../repos/integrations';
import { addEntry, ensureCatalogMetric, linkMetricToGoal } from '../repos/metrics';
import { getQuarterReview, previousIntention } from '../repos/quarterly-reviews';
import { replaceLinks, upsertTasks } from '../repos/tasks';
import { createUser } from '../repos/users';
import { buildQuarterDigests, saveQuarterStep } from './quarter-review';

// Reviewing Q3 2026 (Jul 1 - Sep 30) from mid November.
const NOW = new Date('2026-11-18T10:00:00Z');
const QC = {
	quarter: quarterOf('2026-08-01'),
	timezone: 'Europe/Belgrade',
	weekStart: 1 as const,
	now: NOW
};

let A: { userId: string };
let B: { userId: string };
let weight: string;
let exam: string;
let gym: string;

const task = (externalId: string, completedAt: string | null) => ({
	externalId,
	title: externalId,
	status: completedAt ? ('completed' as const) : ('open' as const),
	dueDate: null,
	priority: 1 as const,
	completedAt: completedAt ? new Date(completedAt) : null,
	containerIds: [],
	tags: [],
	url: null
});

beforeAll(async () => {
	const s = Date.now();
	A = { userId: (await createUser({ email: `qr-a-${s}@t.dev`, password: 'passw0rd-A!' })).id };
	B = { userId: (await createUser({ email: `qr-b-${s}@t.dev`, password: 'passw0rd-B!' })).id };

	weight = (await createGoal(A, { type: 'metric', title: 'Weight' })).id;
	const m = await ensureCatalogMetric(A, 'body.weight', { metric: 'Weight' });
	await linkMetricToGoal(A, {
		goalId: weight,
		metricId: m.id,
		startValue: 90,
		targetValue: 80,
		direction: 'down'
	});
	for (const [at, v] of [
		['2026-06-20T07:00:00Z', 88],
		['2026-07-10T07:00:00Z', 87],
		['2026-09-25T07:00:00Z', 85],
		['2026-10-05T07:00:00Z', 84]
	] as const)
		await addEntry(A, { metricId: m.id, value: v, measuredAt: new Date(at) });

	exam = (await createGoal(A, { type: 'project', title: 'Exam' })).id;
	await addPhase(A, exam, { title: 'Chapter 1', dueDate: '2026-07-31' });
	await addPhase(A, exam, { title: 'Chapter 2', dueDate: '2026-09-15' });
	const [p1] = await listPhases(A, exam);
	await setPhaseCompleted(A, p1.id, true); // completed "now" (November): after its July deadline
	const integ = await createIntegration(A, { providerId: 'stub', label: 's', authType: 'none' });
	await upsertTasks(A, integ, [
		task('jul', '2026-07-15T10:00:00Z'),
		task('sep1', '2026-09-02T10:00:00Z'),
		task('sep2', '2026-09-30T22:30:00Z'), // Oct 1 00:30 in Belgrade: outside Q3
		task('open', null)
	]);
	const { listIntegrationTasks } = await import('../repos/tasks');
	const rows = await listIntegrationTasks(A, integ);
	await replaceLinks(
		A,
		integ,
		rows.map((r) => ({ goalId: exam, phaseId: null, taskId: r.id, viaRuleId: 'r' }))
	);

	gym = (await createGoal(A, { type: 'habit', title: 'Gym', weeklyTarget: 2 })).id;
	for (const d of ['2026-07-06', '2026-07-08', '2026-07-14']) await setCheckin(A, gym, d, true);
});

describe('quarterly review digests', () => {
	it('shows the metric change across the quarter, toward the target', async () => {
		const d = (await buildQuarterDigests(A, QC)).find((x) => x.goalId === weight)!;
		expect(d.metrics[0]).toMatchObject({
			start: 88,
			end: 85,
			change: -3,
			toward: true,
			entries: 2
		});
		expect(d.metrics[0].progressStart).toBeCloseTo(0.2);
		expect(d.metrics[0].progressEnd).toBeCloseTo(0.5);
	});

	it('counts tasks per local month and flags phases that missed their deadline', async () => {
		const d = (await buildQuarterDigests(A, QC)).find((x) => x.goalId === exam)!;
		expect(d.tasksDone).toBe(2);
		expect(d.tasksByMonth).toEqual([
			{ month: '2026-07-01', done: 1 },
			{ month: '2026-08-01', done: 0 },
			{ month: '2026-09-01', done: 1 }
		]);
		expect(d.phasesMissed).toEqual(['Chapter 1', 'Chapter 2']);
		expect(d.phasesDone).toEqual([]);
	});

	it('counts habit weeks that met the quota', async () => {
		const d = (await buildQuarterDigests(A, QC)).find((x) => x.goalId === gym)!;
		expect(d.habit!.weeks).toHaveLength(13);
		expect(d.habit!.met).toBe(1);
	});

	it('saves a snapshot and intention per goal, private to the owner', async () => {
		await saveQuarterStep(A, QC, { goalId: exam, intention: 'Finish chapter 2 early' });
		const saved = await getQuarterReview(A, '2026-07-01');
		expect(saved!.items).toHaveLength(1);
		expect(saved!.items[0].intention).toBe('Finish chapter 2 early');
		expect(await previousIntention(A, exam, '2026-10-01')).toEqual({
			quarterStart: '2026-07-01',
			intention: 'Finish chapter 2 early'
		});
		expect(await getQuarterReview(B, '2026-07-01')).toBeUndefined();
		await expect(saveQuarterStep(B, QC, { goalId: exam, intention: 'x' })).rejects.toThrow();
	});
});
