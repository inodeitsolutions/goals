import { beforeAll, describe, expect, it } from 'vitest';
import { createGoal, setGoalStatus } from '../repos/goals';
import { createIntegration } from '../repos/integrations';
import { replaceLinks, upsertTasks } from '../repos/tasks';
import { createUser } from '../repos/users';
import { buildBoardTasks } from './board';

const NOW = new Date('2026-11-02T12:00:00Z');
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const base = {
	status: 'open' as const,
	dueDate: null,
	priority: 1 as const,
	completedAt: null,
	containerIds: [],
	tags: [],
	url: null
};

let A: { userId: string };
let B: { userId: string };
let g1: string, g2: string, g3: string;

beforeAll(async () => {
	const stamp = Date.now();
	A = { userId: (await createUser({ email: `ba-${stamp}@t.dev`, password: 'passw0rd-A!' })).id };
	B = { userId: (await createUser({ email: `bb-${stamp}@t.dev`, password: 'passw0rd-B!' })).id };
	const integ = await createIntegration(A, { providerId: 'stub', label: 's', authType: 'none' });

	await upsertTasks(A, integ, [
		{ ...base, externalId: 't1', title: 'open dated', dueDate: '2026-11-05', priority: 4 },
		// 23:30 UTC on Nov 1 is already Nov 2 in Belgrade
		{
			...base,
			externalId: 't2',
			title: 'done recently',
			status: 'completed',
			completedAt: new Date('2026-11-01T23:30:00Z')
		},
		{
			...base,
			externalId: 't3',
			title: 'done long ago',
			status: 'completed',
			completedAt: day(120)
		}
	]);
	g1 = (await createGoal(A, { type: 'project', title: 'G1' })).id;
	g2 = (await createGoal(A, { type: 'area', title: 'G2' })).id;
	g3 = (await createGoal(A, { type: 'area', title: 'G3' })).id;
	await setGoalStatus(A, g3, 'abandoned');

	const { db } = await import('../db');
	const { tasks } = await import('../db/schema');
	const { eq } = await import('drizzle-orm');
	const rows = await db.select().from(tasks).where(eq(tasks.integrationId, integ));
	const id = (title: string) => rows.find((r) => r.title === title)!.id;
	await replaceLinks(A, integ, [
		{ goalId: g1, phaseId: null, taskId: id('open dated'), viaRuleId: 'r' },
		{ goalId: g2, phaseId: null, taskId: id('open dated'), viaRuleId: 'r' },
		{ goalId: g3, phaseId: null, taskId: id('open dated'), viaRuleId: 'r' },
		{ goalId: g1, phaseId: null, taskId: id('done recently'), viaRuleId: 'r' },
		{ goalId: g1, phaseId: null, taskId: id('done long ago'), viaRuleId: 'r' }
	]);
});

describe('buildBoardTasks', () => {
	it('lists each task once with all its ACTIVE goals, hiding old completed tasks', async () => {
		const list = await buildBoardTasks(A, { timezone: 'Europe/Belgrade', now: NOW });
		expect(list.map((t) => t.title).sort()).toEqual(['done recently', 'open dated']);
		const open = list.find((t) => t.title === 'open dated')!;
		expect(open.goals.map((g) => g.title).sort()).toEqual(['G1', 'G2']); // G3 is abandoned
		expect(open).toMatchObject({
			dueDate: '2026-11-05',
			priority: 4,
			status: 'open',
			canComplete: false
		}); // stub provider is unregistered
	});

	it('resolves the completion day in the user zone', async () => {
		const list = await buildBoardTasks(A, { timezone: 'Europe/Belgrade', now: NOW });
		expect(list.find((t) => t.title === 'done recently')!.completedDate).toBe('2026-11-02');
		const utc = await buildBoardTasks(A, { timezone: 'UTC', now: NOW });
		expect(utc.find((t) => t.title === 'done recently')!.completedDate).toBe('2026-11-01');
	});

	it('filtering by an archived goal still shows its tasks', async () => {
		const list = await buildBoardTasks(A, { timezone: 'UTC', goalId: g3, now: NOW });
		expect(list.map((t) => t.title)).toEqual(['open dated']);
		expect(list[0].goals).toEqual([{ id: g3, title: 'G3' }]);
	});

	it("another user sees nothing, even asking for A's goal", async () => {
		expect(await buildBoardTasks(B, { timezone: 'UTC', now: NOW })).toEqual([]);
		expect(await buildBoardTasks(B, { timezone: 'UTC', goalId: g1, now: NOW })).toEqual([]);
	});
});
