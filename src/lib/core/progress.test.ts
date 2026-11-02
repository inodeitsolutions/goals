import { describe, expect, it } from 'vitest';
import { isTargetReached, metricProgress, ratioDone } from './progress';

const lose = { start: 92, target: 85, direction: 'down' as const };
const gain = { start: 60, target: 70, direction: 'up' as const };

describe('metricProgress', () => {
	it('is 0 at start and 1 at target', () => {
		expect(metricProgress(lose, 92)).toBe(0);
		expect(metricProgress(lose, 85)).toBe(1);
	});
	it('interpolates for both directions', () => {
		expect(metricProgress(lose, 88.5)).toBeCloseTo(0.5);
		expect(metricProgress(gain, 65)).toBeCloseTo(0.5);
	});
	it('clamps overshoot and regression', () => {
		expect(metricProgress(lose, 80)).toBe(1);
		expect(metricProgress(lose, 95)).toBe(0);
		expect(metricProgress(gain, 50)).toBe(0);
	});
	it('handles a degenerate span', () => {
		expect(metricProgress({ start: 5, target: 5, direction: 'up' }, 5)).toBe(1);
		expect(metricProgress({ start: 5, target: 5, direction: 'up' }, 4)).toBe(0);
	});
});

describe('isTargetReached', () => {
	it('respects direction', () => {
		expect(isTargetReached(lose, 85)).toBe(true);
		expect(isTargetReached(lose, 86)).toBe(false);
		expect(isTargetReached(gain, 70)).toBe(true);
	});
});

describe('ratioDone', () => {
	it('is 0 for no items', () => {
		expect(ratioDone(0, 0)).toBe(0);
		expect(ratioDone(2, 4)).toBe(0.5);
	});
});
