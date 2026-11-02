import { describe, expect, it } from 'vitest';
import { startOfWeek } from './time';

describe('startOfWeek', () => {
	it('Monday start, in the middle of the week', () => {
		// Wed 2026-03-11 15:00 in Belgrade (CET, UTC+1) -> Mon 2026-03-09 00:00 local = 2026-03-08T23:00Z
		expect(startOfWeek(new Date('2026-03-11T14:00:00Z'), 'Europe/Belgrade', 1).toISOString()).toBe(
			'2026-03-08T23:00:00.000Z'
		);
	});
	it('Sunday start', () => {
		expect(startOfWeek(new Date('2026-03-11T14:00:00Z'), 'Europe/Belgrade', 0).toISOString()).toBe(
			'2026-03-07T23:00:00.000Z'
		);
	});
	it('on the first day itself and just before midnight local', () => {
		expect(
			startOfWeek(new Date('2026-03-09T00:30:00+01:00'), 'Europe/Belgrade', 1).toISOString()
		).toBe('2026-03-08T23:00:00.000Z');
		// Sunday 23:30 local still belongs to the week that started the previous Monday
		expect(
			startOfWeek(new Date('2026-03-15T23:30:00+01:00'), 'Europe/Belgrade', 1).toISOString()
		).toBe('2026-03-08T23:00:00.000Z');
	});
	it('handles DST shifts (week spanning the March change)', () => {
		// Thu 2026-04-02 (CEST, UTC+2) -> Mon 2026-03-30 00:00 CEST = 2026-03-29T22:00Z
		expect(startOfWeek(new Date('2026-04-02T10:00:00Z'), 'Europe/Belgrade', 1).toISOString()).toBe(
			'2026-03-29T22:00:00.000Z'
		);
	});
});
