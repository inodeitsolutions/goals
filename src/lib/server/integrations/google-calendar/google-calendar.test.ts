import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ProviderAuthError, ProviderRateLimitError } from '../sdk';
import { googleCalendar } from './index';

const TOKEN = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/calendar/v3';
const server = setupServer();

beforeAll(() => {
	vi.stubEnv('GOOGLE_CLIENT_ID', 'cid');
	vi.stubEnv('GOOGLE_CLIENT_SECRET', 'csecret');
	server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
	server.close();
	vi.unstubAllEnvs();
});

const creds = (over: Record<string, string> = {}) => ({
	refreshToken: 'r1',
	accessToken: 'a1',
	expiresAt: String(Date.now() + 3_600_000),
	calendarId: 'cal1',
	...over
});
const saved: Record<string, string>[] = [];
const provider = (c = creds()) =>
	googleCalendar.createProvider({
		config: {},
		credentials: c,
		timezone: 'Europe/Belgrade',
		saveCredentials: async (x) => void saved.push(x)
	});
const deadline = { key: 'p1', title: 'Exam: Chapter 1', date: '2026-12-01', done: false };

describe('google calendar oauth', () => {
	it('asks only for the app-created-calendars scope, offline', () => {
		const url = new URL(
			googleCalendar.manifest.oauth!.authorizeUrl({
				redirectUri: 'https://x.ts.net/cb',
				state: 's'
			})
		);
		expect(url.searchParams.get('scope')).toBe(
			'https://www.googleapis.com/auth/calendar.app.created'
		);
		expect(url.searchParams.get('access_type')).toBe('offline');
		expect(url.searchParams.get('client_id')).toBe('cid');
		expect(url.searchParams.get('state')).toBe('s');
		expect(googleCalendar.manifest.oauth!.configured()).toBe(true);
	});

	it('exchanges the code and creates the app calendar', async () => {
		let calendarBody: unknown;
		server.use(
			http.post(TOKEN, async ({ request }) => {
				const p = new URLSearchParams(await request.text());
				expect(p.get('grant_type')).toBe('authorization_code');
				expect(p.get('code')).toBe('c0de');
				return HttpResponse.json({ access_token: 'a1', expires_in: 3600, refresh_token: 'r1' });
			}),
			http.post(`${API}/calendars`, async ({ request }) => {
				calendarBody = await request.json();
				return HttpResponse.json({ id: 'newcal' });
			})
		);
		const c = await googleCalendar.manifest.oauth!.exchangeCode({
			code: 'c0de',
			redirectUri: 'https://x.ts.net/cb',
			timezone: 'Europe/Belgrade'
		});
		expect(c).toMatchObject({ refreshToken: 'r1', accessToken: 'a1', calendarId: 'newcal' });
		expect(calendarBody).toMatchObject({ timeZone: 'Europe/Belgrade' });
	});

	it('treats a rejected grant as an auth error', async () => {
		server.use(
			http.post(TOKEN, () => HttpResponse.json({ error: 'invalid_grant' }, { status: 400 }))
		);
		await expect(provider(creds({ accessToken: '' })).verify!()).rejects.toBeInstanceOf(
			ProviderAuthError
		);
	});
});

describe('google calendar deadlines', () => {
	it('creates an all-day, non-blocking event and returns its id', async () => {
		let body: Record<string, unknown> = {};
		server.use(
			http.post(`${API}/calendars/cal1/events`, async ({ request }) => {
				expect(request.headers.get('authorization')).toBe('Bearer a1');
				body = (await request.json()) as Record<string, unknown>;
				return HttpResponse.json({ id: 'ev1' });
			})
		);
		expect(await provider().deadlines!.upsertDeadline(null, deadline)).toBe('ev1');
		expect(body).toMatchObject({
			summary: 'Exam: Chapter 1',
			start: { date: '2026-12-01' },
			end: { date: '2026-12-02' },
			transparency: 'transparent'
		});
	});

	it('updates in place, and re-creates an event deleted in Google', async () => {
		server.use(
			http.put(`${API}/calendars/cal1/events/ev1`, () => HttpResponse.json({ id: 'ev1' })),
			http.put(`${API}/calendars/cal1/events/gone`, () => new HttpResponse(null, { status: 404 })),
			http.post(`${API}/calendars/cal1/events`, () => HttpResponse.json({ id: 'ev2' }))
		);
		const d = provider().deadlines!;
		expect(await d.upsertDeadline('ev1', deadline)).toBe('ev1');
		expect(await d.upsertDeadline('gone', deadline)).toBe('ev2');
	});

	it('makes a new calendar when the app calendar was deleted', async () => {
		saved.length = 0;
		server.use(
			http.post(`${API}/calendars/cal1/events`, () => new HttpResponse(null, { status: 404 })),
			http.post(`${API}/calendars`, () => HttpResponse.json({ id: 'cal2' })),
			http.post(`${API}/calendars/cal2/events`, () => HttpResponse.json({ id: 'ev9' }))
		);
		expect(await provider().deadlines!.upsertDeadline(null, deadline)).toBe('ev9');
		expect(saved.at(-1)).toMatchObject({ calendarId: 'cal2' });
	});

	it('ignores deleting an event that is already gone', async () => {
		server.use(
			http.delete(`${API}/calendars/cal1/events/ev1`, () => new HttpResponse(null, { status: 410 }))
		);
		await expect(provider().deadlines!.deleteDeadline('ev1')).resolves.toBeUndefined();
	});

	it('refreshes an expired token once, stores it and retries', async () => {
		saved.length = 0;
		let calls = 0;
		server.use(
			http.post(TOKEN, () => HttpResponse.json({ access_token: 'a2', expires_in: 3600 })),
			http.post(`${API}/calendars/cal1/events`, ({ request }) => {
				calls++;
				return request.headers.get('authorization') === 'Bearer a2'
					? HttpResponse.json({ id: 'ev3' })
					: new HttpResponse(null, { status: 401 });
			})
		);
		expect(await provider().deadlines!.upsertDeadline(null, deadline)).toBe('ev3');
		expect(calls).toBe(2);
		expect(saved.at(-1)).toMatchObject({ accessToken: 'a2', refreshToken: 'r1' });
	});

	it('maps rate limits', async () => {
		server.use(
			http.post(
				`${API}/calendars/cal1/events`,
				() =>
					new HttpResponse('{"error":{"errors":[{"reason":"rateLimitExceeded"}]}}', {
						status: 403,
						headers: { 'Retry-After': '30' }
					})
			)
		);
		await expect(provider().deadlines!.upsertDeadline(null, deadline)).rejects.toBeInstanceOf(
			ProviderRateLimitError
		);
	});
});
