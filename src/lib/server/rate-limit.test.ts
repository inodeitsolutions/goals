import { describe, expect, it } from 'vitest';
import { RateLimiter } from './rate-limit';

describe('RateLimiter', () => {
	it('allows up to the limit, then blocks until the window ends', () => {
		let now = 1_000;
		const rl = new RateLimiter(3, 60_000, () => now);
		for (let i = 0; i < 3; i++) {
			expect(rl.check('k').ok).toBe(true);
			rl.hit('k');
		}
		const blocked = rl.check('k');
		expect(blocked.ok).toBe(false);
		expect(blocked.retryAfterSec).toBe(60);
		now += 30_000;
		expect(rl.check('k').retryAfterSec).toBe(30);
		now += 30_001;
		expect(rl.check('k').ok).toBe(true);
	});
	it('keys are independent and reset clears one', () => {
		const rl = new RateLimiter(1, 60_000, () => 0);
		rl.hit('a');
		expect(rl.check('a').ok).toBe(false);
		expect(rl.check('b').ok).toBe(true);
		rl.reset('a');
		expect(rl.check('a').ok).toBe(true);
	});
	it('starts a fresh window after expiry', () => {
		let now = 0;
		const rl = new RateLimiter(1, 1000, () => now);
		rl.hit('k');
		now = 1001;
		rl.hit('k');
		expect(rl.check('k').ok).toBe(false); // new window has 1 hit, limit 1
		now = 2002;
		expect(rl.check('k').ok).toBe(true);
	});
});
