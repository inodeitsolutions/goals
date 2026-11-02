/**
 * Fixed-window attempt counter, in memory (one instance). Counts are per key; `check` is called
 * before expensive work, `hit` records a failure, `reset` clears a key after success.
 */
export class RateLimiter {
	private buckets = new Map<string, { count: number; resetAt: number }>();

	constructor(
		private limit: number,
		private windowMs: number,
		private now: () => number = Date.now
	) {}

	check(key: string): { ok: boolean; retryAfterSec: number } {
		const b = this.buckets.get(key);
		if (!b || b.resetAt <= this.now()) return { ok: true, retryAfterSec: 0 };
		return b.count >= this.limit
			? { ok: false, retryAfterSec: Math.ceil((b.resetAt - this.now()) / 1000) }
			: { ok: true, retryAfterSec: 0 };
	}

	hit(key: string): void {
		const t = this.now();
		const b = this.buckets.get(key);
		if (!b || b.resetAt <= t) {
			if (this.buckets.size > 10_000) this.sweep(t); // bound memory under a flood of keys
			this.buckets.set(key, { count: 1, resetAt: t + this.windowMs });
		} else b.count++;
	}

	reset(key: string): void {
		this.buckets.delete(key);
	}

	private sweep(t: number) {
		for (const [k, v] of this.buckets) if (v.resetAt <= t) this.buckets.delete(k);
	}
}

const WINDOW = 15 * 60_000;
/** Failed logins: generous per IP (shared NAT), strict per account. */
export const loginByIp = new RateLimiter(20, WINDOW);
export const loginByEmail = new RateLimiter(6, WINDOW);
export const registerByIp = new RateLimiter(5, 60 * 60_000);
