import { beforeAll, describe, expect, it } from 'vitest';
import { createGoal } from '../repos/goals';
import { createIntegration } from '../repos/integrations';
import { addEntry, ensureCatalogMetric, linkMetricToGoal } from '../repos/metrics';
import { getOrCreateReview, saveReviewItem } from '../repos/reviews';
import { replaceLinks, upsertTasks } from '../repos/tasks';
import { createUser } from '../repos/users';
import { buildToday } from './today';

// Tuesday; with Monday weeks, last week's review (Nov 9) sets this week's focus.
const NOW = new Date('2026-11-17T12:00:00Z');
const USER = { timezone: 'Europe/Belgrade', weekStart: 1 };
const base = {
	status: 'open' as const,
	dueDate: null,
	priority: 1 as const,
	completedAt: null,
	containerIds: [],
	tags: [],
	url: null
};

let A: { userId: string };
let project: string;

beforeAll(async () => {
	A = {
		userId: (await createUser({ email: `td-${Date.now()}@t.dev`, password: 'passw0rd-A!' })).id
	};
	project = (await createGoal(A, { type: 'project', title: 'Exam' })).id;
	const metricGoal = (await createGoal(A, { type: 'metric', title: 'Weight' })).id;

	const integ = await createIntegration(A, { providerId: 'stub', label: 's', authType: 'none' });
	await upsertTasks(A, integ, [
		{ ...base, externalId: 'late', title: 'late', dueDate: '2026-11-15' },
		{ ...base, externalId: 'today-lo', title: 'today low', dueDate: '2026-11-17' },
		{ ...base, externalId: 'today-hi', title: 'today high', dueDate: '2026-11-17', priority: 4 },
		{ ...base, externalId: 'later', title: 'later', dueDate: '2026-11-20' },
		{
			...base,
			externalId: 'done',
			title: 'done',
			status: 'completed',
			completedAt: new Date('2026-11-17T08:00:00Z')
		}
	]);
	const { db } = await import('../db');
	const { tasks } = await import('../db/schema');
	const { eq } = await import('drizzle-orm');
	const rows = await db.select().from(tasks).where(eq(tasks.integrationId, integ));
	await replaceLinks(
		A,
		integ,
		rows.map((r) => ({ goalId: project, phaseId: null, taskId: r.id, viaRuleId: 'r' }))
	);

	const weight = await ensureCatalogMetric(A, 'body.weight', { metric: 'Weight' });
	await linkMetricToGoal(A, {
		goalId: metricGoal,
		metricId: weight.id,
		startValue: 90,
		targetValue: 85,
		direction: 'down'
	});
	await addEntry(A, {
		metricId: weight.id,
		value: 88,
		measuredAt: new Date('2026-11-05T07:00:00Z')
	});

	const review = await getOrCreateReview(A, '2026-11-09');
	await saveReviewItem(A, review.id, project, { snapshot: {}, focus: 'Finish chapter 3' });
	// An older focus for the same goal is ignored.
	const older = await getOrCreateReview(A, '2026-11-02');
	await saveReviewItem(A, older.id, project, { snapshot: {}, focus: 'Old focus' });
});

describe('buildToday', () => {
	it('splits overdue and today tasks by priority and counts what was done today', async () => {
		const t = await buildToday(A, USER, NOW);
		expect(t.today).toBe('2026-11-17');
		expect(t.overdue.map((x) => x.title)).toEqual(['late']);
		expect(t.dueToday.map((x) => x.title)).toEqual(['today high', 'today low']);
		expect(t.doneToday).toBe(1);
		// Overdue tasks are listed directly, so the matching goal alert is dropped.
		expect(t.alerts.some((a) => a.kind === 'tasks_overdue')).toBe(false);
	});

	it("shows last week's focus and reminds about the review and a stale metric", async () => {
		const t = await buildToday(A, USER, NOW);
		expect(t.focus).toEqual([{ goalId: project, goalTitle: 'Exam', focus: 'Finish chapter 3' }]);
		expect(t.reminders.map((r) => r.kind)).toEqual(['review_due', 'metric_stale']);
		expect(t.reminders[1]).toMatchObject({ days: 12 });
	});
});
