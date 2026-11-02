import { describe, expect, it } from 'vitest';
import { backoffMs } from './backoff';

describe('backoffMs', () => {
	const mid = () => 0.5; // jitter factor 1.0
	it('doubles per failure from one minute', () => {
		expect([1, 2, 3, 4].map((n) => backoffMs(n, mid))).toEqual([60_000, 120_000, 240_000, 480_000]);
	});
	it('caps at six hours, jitter included', () => {
		expect(backoffMs(30, mid)).toBe(6 * 3600_000);
		expect(backoffMs(30, () => 0.999)).toBeLessThanOrEqual(6 * 3600_000);
	});
	it('stays within ±25%', () => {
		expect(backoffMs(3, () => 0)).toBe(180_000);
		expect(backoffMs(3, () => 1)).toBe(300_000);
	});
});
