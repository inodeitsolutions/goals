import { ProviderAuthError, ProviderRateLimitError } from '../sdk';

export const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
/** Only calendars this app creates, and their events. */
export const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';

/** Overridable (GOOGLE_TOKEN_URL / GOOGLE_API_BASE) for local tests against a fake server. */
export const tokenUrl = () => process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
export const apiBase = () =>
	process.env.GOOGLE_API_BASE || 'https://www.googleapis.com/calendar/v3';

export class GoogleHttpError extends Error {
	constructor(public status: number) {
		super(`google http ${status}`); // status only: bodies can carry event titles
	}
}

export interface GoogleCredentials {
	refreshToken: string;
	accessToken: string;
	/** Epoch ms when the access token expires. */
	expiresAt: string;
	calendarId: string;
}

export interface OAuthClient {
	clientId: string;
	clientSecret: string;
}

interface TokenResponse {
	access_token: string;
	expires_in: number;
	refresh_token?: string;
}

const retryAfter = (res: Response) => Number(res.headers.get('retry-after')) || 60;

/** POSTs to the token endpoint. A revoked or wrong grant is an auth error. */
export async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
	const res = await fetch(tokenUrl(), {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams(body)
	});
	if (res.status === 429) throw new ProviderRateLimitError(retryAfter(res));
	if (res.status === 400 || res.status === 401) throw new ProviderAuthError('oauth grant rejected');
	if (!res.ok) throw new GoogleHttpError(res.status);
	return (await res.json()) as TokenResponse;
}

/**
 * Calendar API client with access-token refresh. A refreshed token is handed to `onRefresh` so
 * it is stored and reused by the next sync.
 */
export class GoogleCalendarClient {
	constructor(
		private creds: GoogleCredentials,
		private oauth: OAuthClient,
		private onRefresh?: (c: GoogleCredentials) => Promise<void>
	) {}

	get calendarId(): string {
		return this.creds.calendarId;
	}

	async setCalendar(calendarId: string): Promise<void> {
		this.creds = { ...this.creds, calendarId };
		await this.onRefresh?.(this.creds);
	}

	async refresh(): Promise<void> {
		const t = await tokenRequest({
			grant_type: 'refresh_token',
			refresh_token: this.creds.refreshToken,
			client_id: this.oauth.clientId,
			client_secret: this.oauth.clientSecret
		});
		this.creds = {
			...this.creds,
			accessToken: t.access_token,
			expiresAt: String(Date.now() + t.expires_in * 1000),
			refreshToken: t.refresh_token ?? this.creds.refreshToken
		};
		await this.onRefresh?.(this.creds);
	}

	async request<T>(method: string, path: string, body?: unknown): Promise<T | null> {
		if (!this.creds.accessToken || Number(this.creds.expiresAt) - 60_000 < Date.now())
			await this.refresh();
		let res = await this.send(method, path, body);
		if (res.status === 401) {
			await this.refresh();
			res = await this.send(method, path, body);
		}
		if (res.status === 429) throw new ProviderRateLimitError(retryAfter(res));
		if (res.status === 403) {
			const reason = await res.text();
			if (/rateLimitExceeded|userRateLimitExceeded/.test(reason))
				throw new ProviderRateLimitError(retryAfter(res));
			throw new ProviderAuthError('calendar access denied');
		}
		if (res.status === 401) throw new ProviderAuthError('calendar token rejected');
		if (!res.ok) throw new GoogleHttpError(res.status);
		const text = await res.text();
		return (text ? JSON.parse(text) : null) as T;
	}

	private send(method: string, path: string, body?: unknown): Promise<Response> {
		return fetch(`${apiBase()}${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${this.creds.accessToken}`,
				...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
			},
			body: body !== undefined ? JSON.stringify(body) : undefined
		});
	}
}
