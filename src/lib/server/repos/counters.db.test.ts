import { beforeAll, describe, expect, it } from 'vitest';
import { counterViews } from '../services/counters';
import { createCounter, deleteCounter, listCounters, restartCounter } from './counters';
import { createUser } from './users';

let A: { userId: string };
let B: { userId: string };

beforeAll(async () => {
	const s = Date.now();
	A = { userId: (await createUser({ email: `ca-${s}@t.dev`, password: 'passw0rd-A!' })).id };
	B = { userId: (await createUser({ email: `cb-${s}@t.dev`, password: 'passw0rd-B!' })).id };
});

describe('day counters', () => {
	it('counts days from the start date', async () => {
		await createCounter(A, { title: 'No alcohol', startDate: '2026-11-20' });
		const [c] = await counterViews(A, '2026-11-30');
		expect(c).toMatchObject({ title: 'No alcohol', days: 10, best: 10, next: 14, startsIn: 0 });
	});

	it('restarts from today and keeps the longest run as the record', async () => {
		const [c] = await listCounters(A);
		expect(await restartCounter(A, c.id, '2026-11-30')).toBe(true);
		expect(await counterViews(A, '2026-12-02')).toMatchObject([{ days: 2, best: 10 }]);
		// A shorter run does not lower the record.
		await restartCounter(A, c.id, '2026-12-02');
		expect(await listCounters(A)).toMatchObject([{ startDate: '2026-12-02', bestDays: 10 }]);
	});

	it("another user cannot see, restart or delete someone's counter", async () => {
		const [c] = await listCounters(A);
		expect(await listCounters(B)).toEqual([]);
		expect(await restartCounter(B, c.id, '2027-01-01')).toBe(false);
		await deleteCounter(B, c.id);
		expect(await listCounters(A)).toMatchObject([{ id: c.id, startDate: '2026-12-02' }]);
	});

	it('deletes a counter', async () => {
		const [c] = await listCounters(A);
		await deleteCounter(A, c.id);
		expect(await listCounters(A)).toEqual([]);
	});
});
