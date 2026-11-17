import { beforeAll, describe, expect, it } from 'vitest';
import { summarizeGoal } from '../services/goal-summary';
import { createGoal, getGoal } from './goals';
import { listCheckins, setCheckin } from './habits';
import { createUser } from './users';

// Saturday Nov 21; Monday weeks start on Nov 16, Nov 9, Nov 2.
const NOW = new Date('2026-11-21T10:00:00Z');
const OPTS = { now: NOW, timezone: 'Europe/Belgrade', weekStart: 1 };

let A: { userId: string };
let B: { userId: string };
let habit: string;
let project: string;

beforeAll(async () => {
	const stamp = Date.now();
	A = { userId: (await createUser({ email: `hb-a-${stamp}@t.dev`, password: 'passw0rd-A!' })).id };
	B = { userId: (await createUser({ email: `hb-b-${stamp}@t.dev`, password: 'passw0rd-B!' })).id };
	habit = (await createGoal(A, { type: 'habit', title: 'Gym', weeklyTarget: 3 })).id;
	project = (await createGoal(A, { type: 'project', title: 'Exam' })).id;
});

describe('habit check-ins', () => {
	it('checks and unchecks a day idempotently', async () => {
		expect(await setCheckin(A, habit, '2026-11-16', true)).toBe(true);
		expect(await setCheckin(A, habit, '2026-11-16', true)).toBe(true);
		expect(await setCheckin(A, habit, '2026-11-17', true)).toBe(true);
		expect(await listCheckins(A, habit, '2026-11-01')).toEqual(['2026-11-16', '2026-11-17']);
		await setCheckin(A, habit, '2026-11-17', false);
		expect(await listCheckins(A, habit, '2026-11-01')).toEqual(['2026-11-16']);
	});

	it("refuses other goal types and another user's habit", async () => {
		expect(await setCheckin(A, project, '2026-11-16', true)).toBe(false);
		expect(await setCheckin(B, habit, '2026-11-18', true)).toBe(false);
		expect(await listCheckins(B, habit, '2026-11-01')).toEqual([]);
		expect(await listCheckins(A, habit, '2026-11-01')).toEqual(['2026-11-16']);
	});

	it('summarizes the week, the streak and whether the quota is still reachable', async () => {
		for (const d of ['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-10', '2026-11-12'])
			await setCheckin(A, habit, d, true);
		const s = await summarizeGoal(A, (await getGoal(A, habit))!, OPTS);
		expect(s.habit).toMatchObject({ target: 3, done: 1, today: '2026-11-21' });
		// Nov 9 week had 2 of 3, so the streak broke there.
		expect(s.habit!.weeks.slice(-3).map((w) => w.done)).toEqual([3, 2, 1]);
		expect(s.habit!.streak).toBe(0);
		expect(s.progress).toBeCloseTo(1 / 3);
		// Saturday with 1 of 3: Saturday and Sunday can still make it.
		expect(s.status).toBe('on_track');

		const sunday = await summarizeGoal(A, (await getGoal(A, habit))!, {
			...OPTS,
			now: new Date('2026-11-22T10:00:00Z')
		});
		expect(sunday.status).toBe('behind');
	});
});
