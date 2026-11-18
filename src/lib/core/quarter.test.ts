import { describe, expect, it } from 'vitest';
import { monthOf, previousQuarter, quarterMonths, quarterOf } from './quarter';

describe('quarters', () => {
	it('finds the quarter of a date with an exclusive end', () => {
		expect(quarterOf('2026-11-18')).toEqual({
			start: '2026-10-01',
			end: '2027-01-01',
			year: 2026,
			q: 4
		});
		expect(quarterOf('2026-03-31')).toMatchObject({ start: '2026-01-01', end: '2026-04-01', q: 1 });
	});

	it('steps back across a year boundary', () => {
		expect(previousQuarter('2026-11-18')).toMatchObject({ start: '2026-07-01', q: 3 });
		expect(previousQuarter('2026-02-10')).toMatchObject({
			start: '2025-10-01',
			end: '2026-01-01',
			year: 2025,
			q: 4
		});
	});

	it('lists the months of a quarter', () => {
		expect(quarterMonths(quarterOf('2026-08-15'))).toEqual([
			'2026-07-01',
			'2026-08-01',
			'2026-09-01'
		]);
		expect(monthOf('2026-08-15')).toBe('2026-08-01');
	});
});
