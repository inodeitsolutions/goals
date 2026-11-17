import { ProviderAuthError, ProviderRateLimitError } from '../sdk';

export const GARMIN_BASE = 'https://personal.connectapi.garmin.com';
const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';

/** Overridable (GARMIN_BASE_URL) for local tests against a fake server. */
export const garminBase = () => process.env.GARMIN_BASE_URL || GARMIN_BASE;

export class GarminHttpError extends Error {
	constructor(public status: number) {
		super(`garmin http ${status}`); // status only: bodies carry health data
	}
}

/**
 * Garmin Connect Personal API (read-only). The personal API key is exchanged for a short-lived
 * bearer JWT (POST with `Authorization: ApiKey <key>`), which then authorizes the GETs. The token
 * lives only for this client instance, i.e. one sync. Requests are serialized with spacing.
 */
export class GarminClient {
	private bearer: string | null = null;
	private last = 0;
	private queue: Promise<unknown> = Promise.resolve();

	constructor(
		private apiKey: string,
		private opts: { minIntervalMs?: number; fetchFn?: typeof fetch } = {}
	) {}

	/** Exchanges the key for a bearer token; a rejected key is an auth error. */
	async authenticate(): Promise<void> {
		const res = await this.send('POST', TOKEN_PATH, {}, `ApiKey ${this.apiKey}`, '*/*');
		const token = (await res.text()).trim();
		if (!token) throw new GarminHttpError(res.status);
		this.bearer = token;
	}

	get<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
		const run = async () => {
			if (!this.bearer) await this.authenticate();
			const res = await this.send('GET', path, query, `Bearer ${this.bearer}`, 'application/json');
			const text = await res.text();
			return (text ? JSON.parse(text) : null) as T;
		};
		const next = this.queue.then(run, run);
		this.queue = next.catch(() => undefined);
		return next;
	}

	private async send(
		method: 'GET' | 'POST',
		path: string,
		query: Record<string, string | number | undefined>,
		authorization: string,
		accept: string
	): Promise<Response> {
		const wait = (this.opts.minIntervalMs ?? 300) - (Date.now() - this.last);
		if (wait > 0) await new Promise((r) => setTimeout(r, wait));
		this.last = Date.now();

		const url = new URL(garminBase() + path);
		for (const [k, v] of Object.entries(query))
			if (v !== undefined) url.searchParams.set(k, String(v));
		const res = await (this.opts.fetchFn ?? fetch)(url, {
			method,
			headers: { Authorization: authorization, Accept: accept }
		});
		if (res.status === 401 || res.status === 403) throw new ProviderAuthError();
		if (res.status === 429) {
			const header = Number(res.headers.get('Retry-After'));
			throw new ProviderRateLimitError(Number.isFinite(header) && header > 0 ? header : 60);
		}
		if (!res.ok) throw new GarminHttpError(res.status);
		return res;
	}
}
