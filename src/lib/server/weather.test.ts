import { beforeEach, describe, expect, it } from 'vitest';

process.env.DATABASE_URL ??= 'mysql://unused';
const { clearForecastCache, getForecast, parseForecast, searchPlaces, toLatin } =
	await import('./weather');

const hours = Array.from({ length: 48 }, (_, i) => i);
const SAMPLE = {
	current: {
		time: '2026-11-30T09:15',
		temperature_2m: 4.2,
		apparent_temperature: 1.1,
		weather_code: 61,
		is_day: 1,
		wind_speed_10m: 12.4
	},
	hourly: {
		time: hours.map(
			(i) => `2026-${i < 24 ? '11-30' : '12-01'}T${String(i % 24).padStart(2, '0')}:00`
		),
		temperature_2m: hours.map((i) => i / 2),
		weather_code: hours.map(() => 3),
		is_day: hours.map((i) => (i % 24 >= 7 && i % 24 < 16 ? 1 : 0))
	},
	daily: {
		temperature_2m_max: [7.5, 6],
		temperature_2m_min: [-1, 0],
		precipitation_probability_max: [80, 10]
	}
};

const PLACE = { lat: '44.80', lon: '20.47', timezone: 'Europe/Belgrade' };
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

beforeEach(() => clearForecastCache());

describe('parseForecast', () => {
	it('maps current conditions, the day range and the coming hours', () => {
		const f = parseForecast(SAMPLE)!;
		expect(f.now).toEqual({ temp: 4.2, feels: 1.1, kind: 'rain', isDay: true, wind: 12.4 });
		expect(f).toMatchObject({ high: 7.5, low: -1, rainChance: 80 });
		expect(f.hours.map((h) => h.time)).toEqual([
			'10:00',
			'13:00',
			'16:00',
			'19:00',
			'22:00',
			'01:00'
		]);
		expect(f.hours[0]).toEqual({ time: '10:00', temp: 5, kind: 'cloudy', isDay: true });
		expect(f.hours[2].isDay).toBe(false);
	});

	it('rejects an unexpected response', () => {
		expect(parseForecast({ current: {} })).toBeNull();
	});
});

describe('getForecast', () => {
	it('sends only the place and caches the answer', async () => {
		const urls: URL[] = [];
		const fetchFn = (async (u: URL) => {
			urls.push(u);
			return ok(SAMPLE);
		}) as unknown as typeof fetch;
		expect((await getForecast(PLACE, { fetchFn, now: 0 }))?.high).toBe(7.5);
		await getForecast(PLACE, { fetchFn, now: 60_000 });
		expect(urls).toHaveLength(1);
		expect(urls[0].searchParams.get('latitude')).toBe('44.80');
		expect(urls[0].searchParams.get('timezone')).toBe('Europe/Belgrade');
	});

	it('keeps the last forecast when a refresh fails, and gives up after six hours', async () => {
		const good = (async () => ok(SAMPLE)) as unknown as typeof fetch;
		const bad = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
		await getForecast(PLACE, { fetchFn: good, now: 0 });
		expect(await getForecast(PLACE, { fetchFn: bad, now: 40 * 60_000 })).not.toBeNull();
		expect(await getForecast(PLACE, { fetchFn: bad, now: 7 * 60 * 60_000 })).toBeNull();
	});

	it('returns null without a cache when the request fails', async () => {
		const down = (async () => {
			throw new Error('offline');
		}) as unknown as typeof fetch;
		expect(await getForecast(PLACE, { fetchFn: down })).toBeNull();
	});
});

describe('searchPlaces', () => {
	it('labels places and rounds their coordinates', async () => {
		const fetchFn = (async () =>
			ok({
				results: [
					{
						name: 'Beograd',
						latitude: 44.80401,
						longitude: 20.46513,
						country: 'Srbija',
						admin1: 'Centralna Srbija'
					},
					{ name: 'Wien', latitude: 48.20849, longitude: 16.37208, admin1: 'Wien' }
				]
			})) as unknown as typeof fetch;
		expect(await searchPlaces('beo', 'sr', fetchFn)).toEqual([
			{ label: 'Beograd, Centralna Srbija, Srbija', lat: 44.8, lon: 20.47 },
			{ label: 'Wien', lat: 48.21, lon: 16.37 }
		]);
	});

	it('writes Cyrillic names in Latin script', async () => {
		expect(toLatin('Централна Србија, Њујорк, Џеп')).toBe('Centralna Srbija, Njujork, Džep');
		const fetchFn = (async () =>
			ok({
				results: [{ name: 'Beograd', latitude: 44.8, longitude: 20.47, country: 'Србија' }]
			})) as unknown as typeof fetch;
		expect((await searchPlaces('beo', 'sr', fetchFn))?.[0].label).toBe('Beograd, Srbija');
	});

	it('returns an empty list for no match and null on failure', async () => {
		const none = (async () => ok({})) as unknown as typeof fetch;
		const bad = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;
		expect(await searchPlaces('zzz', 'en', none)).toEqual([]);
		expect(await searchPlaces('zzz', 'en', bad)).toBeNull();
	});
});
