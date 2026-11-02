import { ProviderAuthError, ProviderRateLimitError } from '../sdk';

export const TODOIST_BASE = 'https://api.todoist.com/api/v1';

/** Overridable (TODOIST_BASE_URL) for local end-to-end tests against a fake server. */
export const todoistBase = () => process.env.TODOIST_BASE_URL || TODOIST_BASE;

export class TodoistHttpError extends Error {
	constructor(public status: number) {
		super(`todoist http ${status}`); // status only: response bodies may contain user data
	}
}

/**
 * Minimal Todoist API v1 client: Bearer auth, serialized requests with a minimum spacing
 * (stays far below Todoist's per-user limits), 401/403 -> auth error, 429 -> rate-limit error.
 */
export class TodoistClient {
	private last = 0;
	private queue: Promise<unknown> = Promise.resolve();

	constructor(
		private token: string,
		private opts: { minIntervalMs?: number; fetchFn?: typeof fetch } = {}
	) {}

	request<T>(
		method: 'GET' | 'POST',
		path: string,
		args: { query?: Record<string, string | number | undefined>; body?: unknown } = {}
	): Promise<T> {
		const run = () => this.exec<T>(method, path, args);
		const next = this.queue.then(run, run);
		this.queue = next.catch(() => undefined);
		return next;
	}

	private async exec<T>(
		method: string,
		path: string,
		{ query, body }: { query?: Record<string, string | number | undefined>; body?: unknown }
	): Promise<T> {
		const wait = (this.opts.minIntervalMs ?? 150) - (Date.now() - this.last);
		if (wait > 0) await new Promise((r) => setTimeout(r, wait));
		this.last = Date.now();

		const url = new URL(todoistBase() + path);
		for (const [k, v] of Object.entries(query ?? {}))
			if (v !== undefined) url.searchParams.set(k, String(v));
		const res = await (this.opts.fetchFn ?? fetch)(url, {
			method,
			headers: {
				Authorization: `Bearer ${this.token}`,
				...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
			},
			body: body !== undefined ? JSON.stringify(body) : undefined
		});

		if (res.status === 401 || res.status === 403) throw new ProviderAuthError();
		if (res.status === 429) {
			const header = Number(res.headers.get('Retry-After'));
			throw new ProviderRateLimitError(Number.isFinite(header) && header > 0 ? header : 30);
		}
		if (!res.ok) throw new TodoistHttpError(res.status);
		const text = await res.text();
		return (text ? JSON.parse(text) : undefined) as T;
	}
}
