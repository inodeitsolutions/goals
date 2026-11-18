import { describe, expect, it } from 'vitest';
import { capacityOf, isWeekend, loadOf, weekLoad } from './capacity';

const open = (durationMin: number | null) => ({ status: 'open' as const, durationMin });
const CAP = { weekdayMin: 120, weekendMin: 240 };

describe('capacityOf', () => {
	it('uses the weekend value on Saturday and Sunday', () => {
		expect(isWeekend('2026-11-21')).toBe(true);
		expect(isWeekend('2026-11-22')).toBe(true);
		expect(isWeekend('2026-11-23')).toBe(false);
		expect(capacityOf('2026-11-21', CAP)).toBe(240);
		expect(capacityOf('2026-11-17', CAP)).toBe(120);
		expect(capacityOf('2026-11-17', { weekdayMin: null, weekendMin: 60 })).toBeNull();
	});
});

describe('loadOf', () => {
	it('sums open estimates, counts unknowns and flags overload', () => {
		const l = loadOf(
			[open(90), open(45), open(null), { status: 'completed', durationMin: 300 }],
			120
		);
		expect(l).toEqual({ minutes: 135, unestimated: 1, capacity: 120, over: true });
		expect(loadOf([open(60)], null).over).toBe(false);
	});
});

describe('weekLoad', () => {
	const days = [
		'2026-11-16',
		'2026-11-17',
		'2026-11-18',
		'2026-11-19',
		'2026-11-20',
		'2026-11-21',
		'2026-11-22'
	];

	it('covers only today and later days', () => {
		const byDay = {
			'2026-11-16': [open(600)],
			'2026-11-17': [open(60)],
			'2026-11-21': [open(300)]
		};
		// Tue-Fri 4 x 120 + Sat/Sun 2 x 240 = 960 available.
		expect(weekLoad(byDay, days, '2026-11-17', CAP)).toEqual({
			minutes: 360,
			unestimated: 0,
			capacity: 960,
			over: false
		});
	});

	it('is null for a past week and has no capacity when none is set', () => {
		expect(weekLoad({}, days, '2026-11-30', CAP)).toBeNull();
		expect(
			weekLoad({}, days, '2026-11-17', { weekdayMin: null, weekendMin: null })?.capacity
		).toBeNull();
	});
});
