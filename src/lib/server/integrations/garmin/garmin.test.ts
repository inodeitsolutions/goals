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
					{ calendarDate: '2026-11-02', heartRate: { restingValue: 52 } },
					{ calendarDate: '2026-11-03', heartRate: null }
				]
			});
		}),
		http.get(`${GARMIN_BASE}/activitylist-service/activities/search/activities`, ({ request }) => {
			log(request);
			const u = new URL(request.url);
			expect(u.searchParams.get('requiredField')).toBe('vO2MaxValue');
			if (u.searchParams.get('startDate') !== '2026-11-01') return HttpResponse.json([]);
			const start = Number(u.searchParams.get('start'));
			// first page is full (99) so the provider must ask for a second one
			const page =
				start === 0
					? Array.from({ length: 99 }, (_, i) => ({
							activityId: i,
							startTimeGMT: `2026-11-0${1 + (i % 2)} 0${6 + Math.floor(i / 60)}:${String(i % 60).padStart(2, '0')}:00`,
							vO2MaxValue: 51
						}))
					: [{ activityId: 999, startTimeGMT: '2026-11-03 17:00:00', vO2MaxValue: 52 }];
			return HttpResponse.json(page);
		})
	);
}

describe('garmin personal api', () => {
	it('exchanges the key once and maps weight, resting HR and VO2 max', async () => {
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
		expect(at('activity.vo2max')).toHaveLength(100);
		expect(new Set(entries.map((e) => e.externalId)).size).toBe(entries.length);
	});

	it('walks long ranges in 31-day windows', async () => {
		const seen: { path: string; query: string; auth: string | null }[] = [];
		mockApi(seen);
		await provider('key-1', 'UTC').metrics!.fetchEntries!({
			from: new Date('2026-01-01T00:00:00Z'),
			to: new Date('2026-03-15T00:00:00Z')
		});
		expect(seen.filter((s) => s.path.includes('weight')).map((s) => s.path)).toEqual([
			'/weight-service/weight/range/2026-01-01/2026-01-31',
			'/weight-service/weight/range/2026-02-01/2026-03-03',
			'/weight-service/weight/range/2026-03-04/2026-03-15'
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
