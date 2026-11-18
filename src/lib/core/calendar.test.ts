import { describe, expect, it } from 'vitest';
import {
	addDays,
	addMonths,
	dateIn,
	groupByDay,
	indexByDay,
	monthGrid,
	weekDays,
	type BoardTask
} from './calendar';

const task = (id: string, over: Partial<BoardTask> = {}): BoardTask => ({
	id,
	title: `t${id}`,
	status: 'open',
	dueDate: null,
	completedDate: null,
	priority: 1,
	url: null,
	goals: [],
	phaseTitle: null,
	canComplete: false,
	canReschedule: false,
	durationMin: null,
	canEstimate: false,
	...over
});

describe('date arithmetic', () => {
	it('adds days across month/year and DST boundaries', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2026-03-29', 1)).toBe('2026-03-30'); // EU DST change day
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
	});
	it('adds months with clamping', () => {
		expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
		expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
		expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
	});
	it('dateIn respects the zone around midnight', () => {
		const t = new Date('2026-03-10T23:30:00Z');
		expect(dateIn('Europe/Belgrade', t)).toBe('2026-03-11'); // already tomorrow there
		expect(dateIn('America/New_York', t)).toBe('2026-03-10');
	});
});

describe('weekDays / monthGrid', () => {
	it('Monday and Sunday starts', () => {
		// 2026-11-04 is a Wednesday
		expect(weekDays('2026-11-04', 1)[0]).toBe('2026-11-02');
		expect(weekDays('2026-11-04', 1)[6]).toBe('2026-11-08');
		expect(weekDays('2026-11-04', 0)[0]).toBe('2026-11-01');
	});
	it('the anchor on the first day of the week stays in its own week', () => {
		expect(weekDays('2026-11-02', 1)[0]).toBe('2026-11-02');
		expect(weekDays('2026-11-01', 1)[0]).toBe('2026-10-26'); // Sunday belongs to the previous Mon-week
	});
	it('month grid covers the whole month in full weeks', () => {
		const g = monthGrid('2026-11-15', 1); // Nov 1 2026 is a Sunday
		expect(g[0][0]).toBe('2026-10-26');
		expect(g.flat()).toContain('2026-11-30');
		expect(g.every((w) => w.length === 7)).toBe(true);
		expect(g).toHaveLength(6);
		expect(monthGrid('2027-02-10', 1)).toHaveLength(4); // Feb 2027 starts on Monday, 28 days
		expect(monthGrid('2026-02-10', 1)).toHaveLength(5); // Feb 2026 starts on Sunday
	});
});

describe('groupByDay', () => {
	const days = weekDays('2026-11-04', 1);
	const today = '2026-11-04';

	it('puts open past-due tasks in overdue, undated in noDate, and the rest on their day', () => {
		const r = groupByDay(
			[
				task('late', { dueDate: '2026-10-30' }),
				task('today', { dueDate: '2026-11-04' }),
				task('nodate'),
				task('later', { dueDate: '2026-12-01' })
			],
			days,
			today
		);
		expect(r.overdue.map((t) => t.id)).toEqual(['late']);
		expect(r.noDate.map((t) => t.id)).toEqual(['nodate']);
		expect(r.byDay['2026-11-04'].map((t) => t.id)).toEqual(['today']);
		expect(
			Object.values(r.byDay)
				.flat()
				.map((t) => t.id)
		).not.toContain('later'); // outside the week
	});
	it('completed tasks are never overdue; they sit on their due or completion day', () => {
		const r = groupByDay(
			[
				task('done-late', { status: 'completed', dueDate: '2026-11-03' }),
				task('done-nodue', { status: 'completed', completedDate: '2026-11-05' })
			],
			days,
			today
		);
		expect(r.overdue).toEqual([]);
		expect(r.byDay['2026-11-03'].map((t) => t.id)).toEqual(['done-late']);
		expect(r.byDay['2026-11-05'].map((t) => t.id)).toEqual(['done-nodue']);
	});
	it('orders open before completed, then by priority', () => {
		const r = groupByDay(
			[
				task('c', { dueDate: today, status: 'completed', priority: 4 }),
				task('lo', { dueDate: today, priority: 1 }),
				task('hi', { dueDate: today, priority: 4 })
			],
			days,
			today
		);
		expect(r.byDay[today].map((t) => t.id)).toEqual(['hi', 'lo', 'c']);
	});
});

describe('indexByDay', () => {
	it('indexes dated tasks only', () => {
		const m = indexByDay([task('a', { dueDate: '2026-11-04' }), task('b')]);
		expect([...m.keys()]).toEqual(['2026-11-04']);
	});
});
