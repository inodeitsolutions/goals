import { describe, expect, it } from 'vitest';
import { habitBehind, habitStreak, habitWeeks, habitWeeksBetween } from './habits';

// Tuesday; Monday weeks start on Nov 16, Nov 9, Nov 2.
const TODAY = '2026-11-17';

describe('habitWeeks', () => {
	it('counts check-ins per week, oldest first, current week last', () => {
		const days = [
			'2026-11-02',
			'2026-11-04',
			'2026-11-08',
			'2026-11-10',
			'2026-11-16',
			'2026-11-17'
		];
		const w = habitWeeks(days, TODAY, 1, 3, 3);
		expect(w).toEqual([
			{ start: '2026-11-02', done: 3, met: true },
			{ start: '2026-11-09', done: 1, met: false },
			{ start: '2026-11-16', done: 2, met: false }
		]);
	});

	it('follows a Sunday week start', () => {
		const w = habitWeeks(['2026-11-15'], TODAY, 0, 1, 1);
		expect(w).toEqual([{ start: '2026-11-15', done: 1, met: true }]);
	});
});

describe('habitStreak', () => {
	const week = (met: boolean) => ({ start: '', done: 0, met });

	it('counts met weeks back from last week while the current one is open', () => {
		expect(habitStreak([week(false), week(true), week(true), week(false)])).toBe(2);
	});

	it('includes the current week once it is met', () => {
		expect(habitStreak([week(true), week(true), week(true)])).toBe(3);
	});

	it('is zero after a missed week', () => {
		expect(habitStreak([week(true), week(false), week(false)])).toBe(0);
	});
});

describe('habitBehind', () => {
	it('is behind only when the remaining days cannot reach the quota', () => {
		// Saturday: Saturday and Sunday are left.
		expect(habitBehind(1, 3, '2026-11-21', 1)).toBe(false);
		expect(habitBehind(0, 3, '2026-11-21', 1)).toBe(true);
		// Sunday is the last day of a Monday week.
		expect(habitBehind(2, 3, '2026-11-22', 1)).toBe(false);
		expect(habitBehind(1, 3, '2026-11-22', 1)).toBe(true);
	});
});

describe('habitWeeksBetween', () => {
	it('takes weeks starting inside the range and not after today', () => {
		// Oct 1 2026 is a Thursday: the first Monday week inside Q4 starts Oct 5.
		const w = habitWeeksBetween(
			['2026-10-05', '2026-10-07', '2026-10-12'],
			'2026-10-01',
			'2027-01-01',
			'2026-10-20',
			1,
			2
		);
		expect(w).toEqual([
			{ start: '2026-10-05', done: 2, met: true },
			{ start: '2026-10-12', done: 1, met: false },
			{ start: '2026-10-19', done: 0, met: false }
		]);
	});
});
