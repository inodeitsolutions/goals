import { beforeAll, describe, expect, it } from 'vitest';
import { createGoal } from '../repos/goals';
import { createCustomMetric, linkMetricToGoal, listEntries } from '../repos/metrics';
import { getReview } from '../repos/reviews';
import { NotFoundError } from '../repos/scope';
import { createUser } from '../repos/users';
import { saveReviewStep, type ReviewContext } from './review';

const rc: ReviewContext = {
	weekStart: '2026-10-26',
	timezone: 'Europe/Belgrade',
	userWeekStart: 1,
	today: '2026-11-02',
	now: new Date('2026-11-02T09:00:00Z')
};

let A: { userId: string };
let B: { userId: string };
let goalId: string;
let weightId: string;
let foreignMetric: string;

beforeAll(async () => {
	const s = Date.now();
	A = { userId: (await createUser({ email: `ra-${s}@t.dev`, password: 'passw0rd-A!' })).id };
	B = { userId: (await createUser({ email: `rb-${s}@t.dev`, password: 'passw0rd-B!' })).id };
	goalId = (await createGoal(A, { type: 'metric', title: 'Lose weight' })).id;
	weightId = (await createCustomMetric(A, { name: 'Weight', unit: 'kg' })).id;
	await linkMetricToGoal(A, {
		goalId,
		metricId: weightId,
		startValue: 95,
		targetValue: 85,
		direction: 'down'
	});
	foreignMetric = (await createCustomMetric(A, { name: 'Unlinked', unit: 'x' })).id;
});

describe('weekly review', () => {
	it('records a missing measurement inside the reviewed week and stores the snapshot + focus', async () => {
		await saveReviewStep(A, rc, { goalId, focus: 'Walk daily', values: { [weightId]: '92,4' } });

		const [entry] = await listEntries(A, weightId);
		expect(entry.value).toBe('92.4000');
		// past week: dated Sunday Nov 1, 12:00 local (CET = UTC+1)
		expect(entry.measuredAt.toISOString()).toBe('2026-11-01T11:00:00.000Z');

		const saved = (await getReview(A, rc.weekStart))!;
		expect(saved.review.completedAt).toBeNull();
		expect(saved.items).toHaveLength(1);
		expect(saved.items[0].focus).toBe('Walk daily');
		const snap = saved.items[0].snapshot as { metrics: { entries: number }[] };
		expect(snap.metrics[0].entries).toBe(1); // snapshot was taken after the entry was added
	});

	it('saving a step again replaces it instead of duplicating', async () => {
		await saveReviewStep(A, rc, { goalId, focus: 'Walk daily + sleep earlier', values: {} });
		const saved = (await getReview(A, rc.weekStart))!;
		expect(saved.items).toHaveLength(1);
		expect(saved.items[0].focus).toBe('Walk daily + sleep earlier');
	});

	it('ignores metrics that are not linked to the goal and blank values', async () => {
		await saveReviewStep(A, rc, {
			goalId,
			focus: null,
			values: { [foreignMetric]: '5', [weightId]: '  ' }
		});
		expect(await listEntries(A, foreignMetric)).toEqual([]);
		expect(await listEntries(A, weightId)).toHaveLength(1);
	});

	it("another user cannot review or see A's goal", async () => {
		await expect(saveReviewStep(B, rc, { goalId, focus: 'x', values: {} })).rejects.toBeInstanceOf(
			NotFoundError
		);
		expect(await getReview(B, rc.weekStart)).toBeUndefined();
	});

	it('reviewing the current week dates new measurements now', async () => {
		const live: ReviewContext = {
			...rc,
			weekStart: '2026-11-02',
			now: new Date('2026-11-03T08:00:00Z')
		};
		await saveReviewStep(A, live, { goalId, focus: null, values: { [weightId]: '92' } });
		const entries = await listEntries(A, weightId);
		expect(entries.at(-1)!.measuredAt.toISOString()).toBe('2026-11-03T08:00:00.000Z');
	});
});
