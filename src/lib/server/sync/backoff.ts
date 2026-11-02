const MIN_MS = 60_000;
const MAX_MS = 6 * 60 * 60_000;

/** Exponential backoff with ±25% jitter: 1 min, 2, 4 ... capped at 6 h. `random` is injectable. */
export function backoffMs(failures: number, random: () => number = Math.random): number {
	const base = Math.min(MAX_MS, MIN_MS * 2 ** Math.max(0, failures - 1));
	const jitter = 0.75 + random() * 0.5;
	return Math.round(Math.min(MAX_MS, base * jitter));
}
