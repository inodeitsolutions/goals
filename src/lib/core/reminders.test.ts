import { describe, expect, it } from 'vitest';
import { buildReminders, type ReminderInput } from './reminders';

const now = new Date('2026-11-17T12:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
const metric = (id: string) => ({ id, name: id, catalogKey: null });
const input = (over: Partial<ReminderInput> = {}): ReminderInput => ({
	now,
	reviewDue: false,
	metrics: [],
	integrations: [],
	...over
});

describe('buildReminders', () => {
	it('is quiet when everything is up to date', () => {
		expect(
			buildReminders(
				input({
					metrics: [{ goalId: 'g', metric: metric('w'), lastAt: daysAgo(2) }],
					integrations: [{ id: 'i', label: 'T', lastError: null, failureCount: 0 }]
				})
			)
		).toEqual([]);
	});

	it('asks for stale or missing measurements once per metric, oldest first', () => {
		const r = buildReminders(
			input({
				metrics: [
					{ goalId: 'g1', metric: metric('w'), lastAt: daysAgo(9) },
					{ goalId: 'g2', metric: metric('w'), lastAt: daysAgo(9) },
					{ goalId: 'g1', metric: metric('hr'), lastAt: daysAgo(7) },
					{ goalId: 'g3', metric: metric('bp'), lastAt: null },
					{ goalId: 'g1', metric: metric('fresh'), lastAt: daysAgo(6) }
				]
			})
		);
		expect(r.map((x) => (x.kind === 'metric_stale' ? [x.metric.id, x.days] : x.kind))).toEqual([
			['bp', null],
			['w', 9],
			['hr', 7]
		]);
	});

	it('puts the review and broken integrations first; transient errors wait', () => {
		const r = buildReminders(
			input({
				reviewDue: true,
				metrics: [{ goalId: 'g', metric: metric('w'), lastAt: null }],
				integrations: [
					{ id: 'a', label: 'Garmin', lastError: 'auth', failureCount: 1 },
					{ id: 'b', label: 'Todoist', lastError: 'todoist http 500', failureCount: 3 },
					{ id: 'c', label: 'Other', lastError: 'todoist http 500', failureCount: 1 }
				]
			})
		);
		expect(r.map((x) => x.kind)).toEqual([
			'review_due',
			'sync_auth',
			'sync_failing',
			'metric_stale'
		]);
	});
});
