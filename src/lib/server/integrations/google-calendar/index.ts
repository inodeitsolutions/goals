import { z } from 'zod';
import * as messages from '#lib/paraglide/messages.js';
import { addDays } from '../../../core/calendar';
import { config } from '../../config';
import { ProviderAuthError, type DeadlineEvent, type IntegrationModule } from '../sdk';
import {
	AUTHORIZE_URL,
	GoogleCalendarClient,
	GoogleHttpError,
	SCOPE,
	tokenRequest,
	type GoogleCredentials,
	type OAuthClient
} from './client';

const oauthClient = (): OAuthClient | null => {
	const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = config();
	return clientId && clientSecret ? { clientId, clientSecret } : null;
};

const enc = encodeURIComponent;
const gone = (e: unknown) => e instanceof GoogleHttpError && (e.status === 404 || e.status === 410);

/** The app's own calendar in the user's account; deadlines go only there. */
async function createCalendar(client: GoogleCalendarClient, timezone: string): Promise<string> {
	const cal = await client.request<{ id: string }>('POST', '/calendars', {
		summary: messages.app_name(),
		timeZone: timezone
	});
	if (!cal?.id) throw new GoogleHttpError(500);
	return cal.id;
}

function eventBody(e: DeadlineEvent) {
	return {
		summary: e.title,
		description: e.url,
		start: { date: e.date },
		end: { date: addDays(e.date, 1) }, // all-day events end on the next day (exclusive)
		transparency: 'transparent', // a deadline does not make the user busy
		status: 'confirmed', // revives an event the user deleted in Google
		extendedProperties: { private: { goalsKey: e.key } }
	};
}

/**
 * Google Calendar (OAuth). Writes phase deadlines as all-day events into a calendar the app
 * creates on connect; never reads or touches the user's other calendars.
 */
export const googleCalendar: IntegrationModule = {
	manifest: {
		id: 'google-calendar',
		name: 'Google Calendar',
		version: '1.0.0',
		capabilities: ['calendar'],
		auth: { type: 'oauth2' },
		configSchema: z.object({}),
		ruleTypes: [],
		syncIntervalMin: 30,
		oauth: {
			configured: () => oauthClient() !== null,
			authorizeUrl: ({ redirectUri, state }) =>
				`${AUTHORIZE_URL}?${new URLSearchParams({
					client_id: oauthClient()?.clientId ?? '',
					redirect_uri: redirectUri,
					response_type: 'code',
					scope: SCOPE,
					access_type: 'offline',
					prompt: 'consent', // always return a refresh token
					state
				})}`,
			exchangeCode: async ({ code, redirectUri, timezone }) => {
				const oauth = oauthClient();
				if (!oauth) throw new ProviderAuthError('google oauth not configured');
				const t = await tokenRequest({
					grant_type: 'authorization_code',
					code,
					redirect_uri: redirectUri,
					client_id: oauth.clientId,
					client_secret: oauth.clientSecret
				});
				if (!t.refresh_token) throw new ProviderAuthError('no refresh token');
				const creds: GoogleCredentials = {
					refreshToken: t.refresh_token,
					accessToken: t.access_token,
					expiresAt: String(Date.now() + t.expires_in * 1000),
					calendarId: ''
				};
				const client = new GoogleCalendarClient(creds, oauth);
				return { ...creds, calendarId: await createCalendar(client, timezone) };
			}
		}
	},
	createProvider: (ctx) => {
		const client = () => {
			const oauth = oauthClient();
			const c = ctx.credentials as GoogleCredentials | null;
			if (!oauth || !c?.refreshToken) throw new ProviderAuthError('not connected');
			return new GoogleCalendarClient(c, oauth, (next) =>
				ctx.saveCredentials ? ctx.saveCredentials({ ...next }) : Promise.resolve()
			);
		};
		let shared: GoogleCalendarClient | null = null;
		const get = () => (shared ??= client());

		async function insert(e: DeadlineEvent): Promise<string> {
			const c = get();
			try {
				const ev = await c.request<{ id: string }>(
					'POST',
					`/calendars/${enc(c.calendarId)}/events`,
					eventBody(e)
				);
				return ev!.id;
			} catch (err) {
				if (!gone(err)) throw err;
				// The user deleted the app's calendar: make a new one and carry on.
				await c.setCalendar(await createCalendar(c, ctx.timezone));
				return insert(e);
			}
		}

		return {
			verify: async () => get().refresh(),
			deadlines: {
				upsertDeadline: async (existingId, e) => {
					if (!existingId) return insert(e);
					const c = get();
					try {
						await c.request(
							'PUT',
							`/calendars/${enc(c.calendarId)}/events/${enc(existingId)}`,
							eventBody(e)
						);
						return existingId;
					} catch (err) {
						if (gone(err)) return insert(e);
						throw err;
					}
				},
				deleteDeadline: async (externalId) => {
					const c = get();
					try {
						await c.request('DELETE', `/calendars/${enc(c.calendarId)}/events/${enc(externalId)}`);
					} catch (err) {
						if (!gone(err)) throw err;
					}
				}
			}
		};
	}
};
