import { describe, expect, it } from 'vitest';
import { digestOf, weekBounds } from './review';
import type { GoalSummary } from './goal-summary';

const tz = 'Europe/Belgrade';
const b = weekBounds('2026-10-26', tz); // Mon Oct 26 .. Sun Nov 1 (DST ended Oct 25)
const at = (iso: string) => new Date(iso);

describe('weekBounds', () => {
	it('spans exactly the local week, DST aware', () => {
		expect(b.from.toISOString()).toBe('2026-10-25T23:00:00.000Z'); // Oct 26 00:00 CET (UTC+1)
		expect(b.to.toISOString()).toBe('2026-11-01T23:00:00.000Z');
	});
	it('a week containing the spring DST change is 167 hours', () => {
		const w = weekBounds('2026-03-23', tz); // change on Mar 29
		expect((w.to.getTime() - w.from.getTime()) / 3_600_000).toBe(167);
	});
});

const summary = (over: Partial<GoalSummary> = {}) =>
	({
		goal: { id: 'g1', title: 'Goal' },
		type: 'metric',
		status: 'on_track',
		progress: 0.4,
		metrics: [],
		phases: [],
		openTasks: [],
		completedTasks: [],
		...over
	}) as unknown as GoalSummary;

describe('digestOf', () => {
	it('summarizes metric movement inside the week and flags missing measurements', () => {
		const m = (id: string, points: { t: number; v: number }[]) => ({
			metric: { id, name: id, catalogKey: null, unit: 'kg', decimals: 1 },
			points,
			current: 90,
			target: 85,
			reached: false
		});
		const d = digestOf(
			summary({
				metrics: [
					m('weight', [
						{ t: at('2026-10-20T08:00:00Z').getTime(), v: 95 }, // before the week
						{ t: at('2026-10-27T08:00:00Z').getTime(), v: 92 },
						{ t: at('2026-10-31T08:00:00Z').getTime(), v: 91 }
					]),
					m('waist', [{ t: at('2026-10-20T08:00:00Z').getTime(), v: 100 }])
				] as never
			}),
			[],
			b,
			'2026-11-02'
		);
		expect(d.metrics[0]).toMatchObject({ entries: 2, first: 92, last: 91, change: -1 });
		expect(d.metrics[1]).toMatchObject({ entries: 0, first: null, change: null });
	});

	it('counts tasks completed in the week, overdue open tasks and notes', () => {
		const d = digestOf(
			summary({
				type: 'area',
				completedTasks: [
					{ title: 'in', completedAt: at('2026-10-28T10:00:00Z') },
					{ title: 'before', completedAt: at('2026-10-20T10:00:00Z') },
					{ title: 'after', completedAt: at('2026-11-02T10:00:00Z') }
				] as never,
				openTasks: [
					{ dueDate: '2026-10-30' },
					{ dueDate: '2026-11-09' },
					{ dueDate: null }
				] as never
			}),
			[{ createdAt: at('2026-10-29T10:00:00Z') }, { createdAt: at('2026-10-01T10:00:00Z') }],
			b,
			'2026-11-02'
		);
		expect(d).toMatchObject({
			tasksDone: 1,
			tasksDoneTitles: ['in'],
			openTasks: 3,
			overdueTasks: 1,
			notes: 1
		});
	});

	it('lists phases finished this week, due soon, and late', () => {
		const d = digestOf(
			summary({
				type: 'project',
				phases: [
					{
						title: 'done-in',
						done: true,
						completedAt: at('2026-10-29T10:00:00Z'),
						dueDate: '2026-10-30',
						status: 'done'
					},
					{
						title: 'done-old',
						done: true,
						completedAt: at('2026-09-01T10:00:00Z'),
						dueDate: '2026-09-02',
						status: 'done'
					},
					{
						title: 'soon',
						done: false,
						completedAt: null,
						dueDate: '2026-11-10',
						status: 'on_track'
					},
					{
						title: 'far',
						done: false,
						completedAt: null,
						dueDate: '2027-01-10',
						status: 'upcoming'
					},
					{ title: 'late', done: false, completedAt: null, dueDate: '2026-10-20', status: 'late' }
				] as never
			}),
			[],
			b,
			'2026-11-02'
		);
		expect(d.phasesDone).toEqual(['done-in']);
		expect(d.phasesDueSoon).toEqual([{ title: 'soon', dueDate: '2026-11-10' }]);
		expect(d.phasesLate).toEqual(['late']);
	});
});
