import { describe, expect, it } from 'vitest';
import { counterState, milestonesAround } from './counters';

const TODAY = '2026-11-30';

describe('milestonesAround', () => {
	it('brackets a run between the fixed milestones', () => {
		expect(milestonesAround(0)).toEqual({ prev: 0, next: 7 });
		expect(milestonesAround(7)).toEqual({ prev: 7, next: 14 });
		expect(milestonesAround(45)).toEqual({ prev: 30, next: 60 });
		expect(milestonesAround(364)).toEqual({ prev: 180, next: 365 });
	});

	it('continues year by year after the first year', () => {
		expect(milestonesAround(365)).toEqual({ prev: 365, next: 730 });
		expect(milestonesAround(800)).toEqual({ prev: 730, next: 1095 });
	});
});

describe('counterState', () => {
	it('counts whole days since the start, zero on the start day', () => {
		expect(counterState(TODAY, 0, TODAY)).toMatchObject({ days: 0, startsIn: 0, ratio: 0 });
		expect(counterState('2026-11-20', 0, TODAY)).toMatchObject({ days: 10, next: 14 });
	});

	it('reports progress between milestones', () => {
		// 10 days: 3 of the 7 days between the 7 and 14 day milestones.
		expect(counterState('2026-11-20', 0, TODAY).ratio).toBeCloseTo(3 / 7);
	});

	it('keeps the stored record until the current run beats it', () => {
		expect(counterState('2026-11-20', 25, TODAY).best).toBe(25);
		expect(counterState('2026-10-01', 25, TODAY).best).toBe(60);
	});

	it('does not count a start date in the future', () => {
		expect(counterState('2026-12-03', 4, TODAY)).toMatchObject({ days: 0, startsIn: 3, best: 4 });
	});
});
