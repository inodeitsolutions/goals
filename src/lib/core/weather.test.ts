import { describe, expect, it } from 'vitest';
import { upcomingHours, weatherKind } from './weather';

describe('weatherKind', () => {
	it('maps WMO codes to drawable conditions', () => {
		expect(weatherKind(0)).toBe('clear');
		expect(weatherKind(2)).toBe('partly');
		expect(weatherKind(3)).toBe('cloudy');
		expect(weatherKind(48)).toBe('fog');
		expect(weatherKind(53)).toBe('drizzle');
		expect(weatherKind(65)).toBe('rain');
		expect(weatherKind(81)).toBe('rain');
		expect(weatherKind(75)).toBe('snow');
		expect(weatherKind(86)).toBe('snow');
		expect(weatherKind(96)).toBe('storm');
	});

	it('falls back to cloudy for unknown codes', () => {
		expect(weatherKind(42)).toBe('cloudy');
	});
});

describe('upcomingHours', () => {
	const times = Array.from(
		{ length: 48 },
		(_, i) => `2026-11-${i < 24 ? '30' : '31'}T${String(i % 24).padStart(2, '0')}:00`
	);

	it('starts after now and steps through the following hours, across midnight', () => {
		expect(upcomingHours(times, '2026-11-30T20:15', 3, 4)).toEqual([21, 24, 27, 30]);
	});

	it('stops at the end of the data', () => {
		expect(upcomingHours(times, '2026-11-31T20:00', 3, 4)).toEqual([45]);
		expect(upcomingHours(times, '2026-12-01T00:00', 3, 4)).toEqual([]);
	});
});
