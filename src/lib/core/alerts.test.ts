import { describe, expect, it } from 'vitest';
import { buildAlerts, type AlertInput } from './alerts';

const today = '2026-11-10';
const goal = (over: Partial<AlertInput> = {}): AlertInput => ({
	goal: { id: 'g1', title: 'Exam' },
	type: 'project',
	status: 'on_track',
	idleDays: 0,
	phases: [],
	openTasks: [],
	metrics: [],
	...over
});

describe('buildAlerts', () => {
	it('is quiet for a healthy goal', () => {
		expect(buildAlerts([goal()], today)).toEqual([]);
	});

	it('reports late and at-risk phases, skipping finished ones', () => {
		const a = buildAlerts(
			[
				goal({
					phases: [
						{ title: 'Ch1', dueDate: '2026-11-05', done: false, status: 'late' },
						{ title: 'Ch2', dueDate: '2026-11-30', done: false, status: 'at_risk' },
						{ title: 'Old', dueDate: '2026-10-01', done: true, status: 'done' }
					]
				})
			],
			today
		);
		expect(a.map((x) => [x.kind, x.severity, x.detail, x.days])).toEqual([
			['phase_late', 'high', 'Ch1', 5],
			['phase_at_risk', 'medium', 'Ch2', undefined]
		]);
	});

	it('warns about phases due within a week, but not later ones', () => {
		const a = buildAlerts(
			[
				goal({
					phases: [
						{ title: 'Soon', dueDate: '2026-11-13', done: false, status: 'on_track' },
						{ title: 'Today', dueDate: '2026-11-10', done: false, status: 'on_track' },
						{ title: 'Far', dueDate: '2026-12-13', done: false, status: 'on_track' }
					]
				})
			],
			today
		);
		expect(a.map((x) => [x.detail, x.days])).toEqual([
			['Soon', 3],
			['Today', 0]
		]);
	});

	it('reports a metric goal that is behind with the metrics at fault', () => {
		const a = buildAlerts(
			[
				goal({
					type: 'metric',
					status: 'behind',
					metrics: [
						{ metric: { name: 'Weight' }, behind: true },
						{ metric: { name: 'Waist' }, behind: false }
					]
				})
			],
			today
		);
		expect(a).toEqual([
			{ kind: 'metric_behind', severity: 'high', goalId: 'g1', goalTitle: 'Exam', detail: 'Weight' }
		]);
	});

	it('reports a habit whose weekly quota is out of reach', () => {
		const a = buildAlerts(
			[goal({ type: 'habit', status: 'behind', habit: { done: 1, target: 3 } })],
			today
		);
		expect(a.map((x) => [x.kind, x.severity, x.detail])).toEqual([
			['habit_behind', 'medium', '1/3']
		]);
	});

	it('counts overdue open tasks and reports inactivity', () => {
		const a = buildAlerts(
			[
				goal({
					status: 'inactive',
					idleDays: 9,
					openTasks: [{ dueDate: '2026-11-01' }, { dueDate: '2026-11-10' }, { dueDate: null }]
				})
			],
			today
		);
		expect(a.map((x) => [x.kind, x.count ?? x.days])).toEqual([
			['tasks_overdue', 1],
			['inactive', 9]
		]);
	});

	it('sorts high before medium before low, then by how long it has been', () => {
		const a = buildAlerts(
			[
				goal({ goal: { id: 'a', title: 'A' }, status: 'inactive', idleDays: 20 }),
				goal({
					goal: { id: 'b', title: 'B' },
					phases: [{ title: 'P', dueDate: '2026-11-09', done: false, status: 'late' }]
				}),
				goal({
					goal: { id: 'c', title: 'C' },
					phases: [{ title: 'Q', dueDate: '2026-11-01', done: false, status: 'late' }]
				})
			],
			today
		);
		expect(a.map((x) => x.goalId)).toEqual(['c', 'b', 'a']);
	});
});
