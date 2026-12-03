import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ProviderAuthError, ProviderRateLimitError } from '../sdk';
import { GARMIN_BASE } from './client';
import { garmin } from './index';
import { parseGmt } from './map';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const TOKEN = `x.${Buffer.from('{"exp":9999999999}').toString('base64url')}.y`;
const provider = (key: string | null = 'key-1', timezone = 'Europe/Belgrade') =>
	garmin.createProvider({ config: {}, credentials: key ? { token: key } : null, timezone });

function mockApi(seen: { path: string; query: string; auth: string | null }[] = []) {
	const log = (request: Request) => {
		const u = new URL(request.url);
		seen.push({ path: u.pathname, query: u.search, auth: request.headers.get('Authorization') });
	};
	server.use(
		http.post(
			`${GARMIN_BASE}/personalapitoken-service/personal-api/personal-api-key/token`,
			({ request }) => {
				log(request);
				return request.headers.get('Authorization') === 'ApiKey key-1'
					? HttpResponse.text(TOKEN)
					: new HttpResponse(null, { status: 401 });
			}
		),
		http.get(`${GARMIN_BASE}/weight-service/weight/range/:s/:e`, ({ request, params }) => {
			log(request);
			if (params.s !== '2026-11-01') return HttpResponse.json({ dailyWeightSummaries: [] });
			return HttpResponse.json({
				dailyWeightSummaries: [
					{
						summaryDate: '2026-11-02',
						allWeightMetrics: [
							// grams, as the service has historically answered
							{
								timestampGMT: '2026-11-02T05:30:00.000+0000',
								weight: 86400,
								bmi: 26.1,
								bodyFat: 21.5,
								bodyWater: 55.2,
								muscleMass: 37200,
								boneMass: 3600
							},
							// kilograms, as documented; missing composition is skipped
							{ timestampGMT: 1793942400000, weight: 86.1, bodyFat: null }
						]
					}
				]
			});
		}),
		http.get(`${GARMIN_BASE}/usersummary-service/v2/dailysummaries`, ({ request }) => {
			log(request);
			const u = new URL(request.url);
			if (u.searchParams.get('startDate') !== '2026-11-01') return HttpResponse.json({ data: [] });
			return HttpResponse.json({
				data: [
					{
						calendarDate: '2026-11-02',
						heartRate: { restingValue: 52 },
						movement: { steps: { value: 9120, goal: 8000 } },
						calories: { burnedActive: 640 },
						intensityMinutes: { moderate: 20, vigorous: 15 },
						stress: { avgLevel: 31 },
						bodyBattery: { minValue: 18, maxValue: 92 },
						respiration: { avgValue: 14 },
						pulseOx: { avgValue: 96 }
					},
					{ calendarDate: '2026-11-03', heartRate: null, movement: { steps: null } }
				]
			});
		}),
		http.get(`${GARMIN_BASE}/hrv-service/hrv/daily/:s/:e`, ({ request, params }) => {
			log(request);
			// no data is a 204 without a body
			if (params.s !== '2026-11-01') return new HttpResponse(null, { status: 204 });
			return HttpResponse.json({
				hrvSummaries: [
					{ calendarDate: '2026-11-02', lastNightAvg: 48, weeklyAvg: 45 },
					{ calendarDate: '2026-11-03', lastNightAvg: null }
				]
			});
		}),
		http.get(`${GARMIN_BASE}/sleep-service/sleep/dailySleepSummariesByDate`, ({ request }) => {
			log(request);
			const u = new URL(request.url);
			if (u.searchParams.get('startDate') !== '2026-11-01') return HttpResponse.json([]);
			return HttpResponse.json([
				{
					calendarDate: '2026-11-02',
					sleepTimeSeconds: 27000,
					sleepScores: { overall: { value: 81 }, deepPercentage: { value: 17 } }
				},
				{ calendarDate: '2026-11-03', sleepTimeSeconds: 25200, sleepScores: null }
			]);
		}),
		http.get(`${GARMIN_BASE}/metrics-service/metrics/maxmet/daily/:s/:e`, ({ request, params }) => {
			log(request);
			if (params.s !== '2026-11-01') return HttpResponse.json([]);
			return HttpResponse.json([
				{ generic: { calendarDate: '2026-11-02', vo2MaxPreciseValue: 51.4, vo2MaxValue: 51 } },
				{ generic: { calendarDate: '2026-11-03', vo2MaxValue: 52 }, cycling: null },
				{ generic: null, cycling: { calendarDate: '2026-11-03', vo2MaxValue: 47 } }
			]);
		})
	);
}

describe('garmin personal api', () => {
	it('exchanges the key once and maps weight, daily, HRV, sleep and VO2 max values', async () => {
		const seen: { path: string; query: string; auth: string | null }[] = [];
		mockApi(seen);
		const entries = await provider().metrics!.fetchEntries!({
			from: new Date('2026-11-01T10:00:00Z'),
			to: new Date('2026-11-03T10:00:00Z')
		});
		expect(seen.filter((s) => s.path.includes('token'))).toHaveLength(1);
		expect(
			seen.filter((s) => !s.path.includes('token')).every((s) => s.auth === `Bearer ${TOKEN}`)
		).toBe(true);
		expect(seen.find((s) => s.path.includes('weight'))?.query).toBe('?includeAll=true');

		const at = (key: string) => entries.filter((e) => e.catalogKey === key);
		expect(at('body.weight').map((e) => e.value)).toEqual([86.4, 86.1]);
		expect(at('body.weight')[0].measuredAt.toISOString()).toBe('2026-11-02T05:30:00.000Z');
		expect(at('body.muscle_kg')[0].value).toBe(37.2);
		expect(at('body.bone_kg')[0].value).toBe(3.6);
		expect(at('body.fat_pct').map((e) => e.value)).toEqual([21.5]);
		expect(at('body.bmi')[0].value).toBe(26.1);
		// local noon in Belgrade (UTC+1 in November)
		expect(at('heart.resting_hr')).toEqual([
			expect.objectContaining({ value: 52, measuredAt: new Date('2026-11-02T11:00:00Z') })
		]);
		const noon = new Date('2026-11-02T11:00:00Z');
		const day = (key: string) =>
			at(key)
				.filter((e) => e.measuredAt.getTime() === noon.getTime())
				.map((e) => e.value);
		expect(day('activity.steps')).toEqual([9120]);
		expect(day('activity.active_kcal')).toEqual([640]);
		expect(day('activity.intensity_min')).toEqual([50]); // vigorous counts twice
		expect(day('wellness.stress')).toEqual([31]);
		expect(day('wellness.body_battery_max')).toEqual([92]);
		expect(day('wellness.body_battery_min')).toEqual([18]);
		expect(day('wellness.respiration')).toEqual([14]);
		expect(day('wellness.spo2')).toEqual([96]);
		expect(at('activity.steps')).toHaveLength(1); // a day without a value is skipped
		expect(at('heart.hrv').map((e) => e.value)).toEqual([48]);
		expect(at('sleep.hours').map((e) => e.value)).toEqual([7.5, 7]);
		expect(at('sleep.score').map((e) => e.value)).toEqual([81]);
		expect(at('activity.vo2max').map((e) => e.value)).toEqual([51.4, 52]);
		expect(new Set(entries.map((e) => e.externalId)).size).toBe(entries.length);
	});

	it('walks long ranges in 28-day windows', async () => {
		const seen: { path: string; query: string; auth: string | null }[] = [];
		mockApi(seen);
		await provider('key-1', 'UTC').metrics!.fetchEntries!({
			from: new Date('2026-01-01T00:00:00Z'),
			to: new Date('2026-03-15T00:00:00Z')
		});
		expect(seen.filter((s) => s.path.includes('weight')).map((s) => s.path)).toEqual([
			'/weight-service/weight/range/2026-01-01/2026-01-28',
			'/weight-service/weight/range/2026-01-29/2026-02-25',
			'/weight-service/weight/range/2026-02-26/2026-03-15'
		]);
		expect(seen.filter((s) => s.path.includes('maxmet')).map((s) => s.path)).toEqual([
			'/metrics-service/metrics/maxmet/daily/2026-01-01/2026-01-28',
			'/metrics-service/metrics/maxmet/daily/2026-01-29/2026-02-25',
			'/metrics-service/metrics/maxmet/daily/2026-02-26/2026-03-15'
		]);
	});

	it('treats a rejected key as an auth error and 429 as rate limiting', async () => {
		mockApi();
		await expect(provider('bad').verify!()).rejects.toBeInstanceOf(ProviderAuthError);
		await expect(provider(null).verify!()).rejects.toBeInstanceOf(ProviderAuthError);
		await expect(provider().verify!()).resolves.toBeUndefined();

		server.use(
			http.get(`${GARMIN_BASE}/weight-service/weight/range/:s/:e`, () =>
				HttpResponse.json({}, { status: 429, headers: { 'Retry-After': '120' } })
			)
		);
		const err = await provider().metrics!.fetchEntries!({
			from: new Date('2026-11-01'),
			to: new Date('2026-11-02')
		}).catch((e) => e);
		expect(err).toBeInstanceOf(ProviderRateLimitError);
		expect(err.retryAfterSec).toBe(120);
	});

	it('parses the instant formats Garmin uses', () => {
		expect(parseGmt('2026-11-02 06:00:00')?.toISOString()).toBe('2026-11-02T06:00:00.000Z');
		expect(parseGmt('2026-11-02T06:00:00.000+0100')?.toISOString()).toBe(
			'2026-11-02T05:00:00.000Z'
		);
		expect(parseGmt(0)?.toISOString()).toBe('1970-01-01T00:00:00.000Z');
		expect(parseGmt('nonsense')).toBeNull();
		expect(parseGmt(null)).toBeNull();
	});
});
