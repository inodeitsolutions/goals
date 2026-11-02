import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
	ProviderAuthError,
	ProviderRateLimitError,
	type TaskInput,
	type TaskSyncResult
} from '../integrations/sdk';

// A controllable provider: tests set `next` to whatever the "remote" should return.
const remote = vi.hoisted(() => ({
	next: null as null | (() => unknown),
	calls: [] as (string | null)[]
}));

vi.mock('../integrations/registry', async () => {
	const { z } = await import('zod');
	const labelRule = {
		id: 'label',
		input: { kind: 'container', param: 'label', containerKind: 'label' },
		paramsSchema: z.object({ label: z.string() }),
		describe: (p: { label: string }) => p.label,
		match: (t: { tags: string[] }, p: { label: string }) => t.tags.includes(p.label)
	};
	const mod = {
		manifest: {
			id: 'stub',
			name: 'Stub',
			version: '1',
			capabilities: ['tasks'],
			auth: { type: 'none' },
			configSchema: z.object({}),
			ruleTypes: [labelRule]
		},
		createProvider: () => ({
			tasks: {
				syncTasks: async (cursor: string | null) => {
					remote.calls.push(cursor);
					return remote.next!();
				}
			}
		})
	};
	return { getModule: (id: string) => (id === 'stub' ? mod : undefined), listModules: () => [mod] };
});

const { createUser } = await import('../repos/users');
const { createGoal, addPhase, listPhases } = await import('../repos/goals');
const { createIntegration, getIntegration } = await import('../repos/integrations');
const { addRule, listGoalTasks, listOpenTasks, listContainers } = await import('../repos/tasks');
const { syncIntegration } = await import('./runner');
const { acquireLease } = await import('./lease');
const { db } = await import('../db');
const { integrations, externalRefs, tasks } = await import('../db/schema');

const task = (id: string, over: Partial<TaskInput> = {}): TaskInput => ({
	externalId: id,
	title: `task ${id}`,
	status: 'open',
	dueDate: null,
	priority: 1,
	completedAt: null,
	containerIds: [],
	tags: ['exam'],
	url: null,
	...over
});
const result = (over: Partial<TaskSyncResult>): TaskSyncResult => ({
	upserts: [],
	deletedExternalIds: [],
	containers: [],
	deletedContainers: [],
	fullSnapshot: false,
	nextCursor: 'c1',
	...over
});

let A: { userId: string };
let B: { userId: string };
let integrationId: string;
let goalId: string;

beforeAll(async () => {
	const stamp = Date.now();
	A = { userId: (await createUser({ email: `sa-${stamp}@t.dev`, password: 'passw0rd-A!' })).id };
	B = { userId: (await createUser({ email: `sb-${stamp}@t.dev`, password: 'passw0rd-B!' })).id };
	integrationId = await createIntegration(A, { providerId: 'stub', label: 's', authType: 'none' });
	await db
		.update(integrations)
		.set({ syncIntervalMin: 15 })
		.where(eq(integrations.id, integrationId));
	goalId = (await createGoal(A, { type: 'project', title: 'Exam' })).id;
	await addRule(A, { goalId, integrationId, ruleType: 'label', params: { label: 'exam' } });
});

describe('sync engine', () => {
	it('full sync stores tasks, containers, links, cursor and schedules the next run', async () => {
		remote.next = () =>
			result({
				fullSnapshot: true,
				upserts: [task('a'), task('b'), task('c', { tags: ['other'] })],
				containers: [{ externalId: 'p1', kind: 'project', name: 'Inbox' }]
			});
		expect(await syncIntegration(A, integrationId)).toBe('ok');

		const i = (await getIntegration(A, integrationId))!;
		expect(i.syncCursor).toBe('c1');
		expect(i.lastError).toBeNull();
		expect(i.nextSyncAt!.getTime()).toBeGreaterThan(Date.now());
		expect(i.leaseUntil).toBeNull();
		expect((await listGoalTasks(A, goalId)).map((t) => t.title).sort()).toEqual([
			'task a',
			'task b'
		]);
		expect((await listContainers(A, integrationId)).map((c) => c.name)).toEqual(['Inbox']);
	});

	it('passes the stored cursor on the next sync', async () => {
		remote.calls.length = 0;
		remote.next = () => result({ fullSnapshot: false, upserts: [], nextCursor: 'c2' });
		await syncIntegration(A, integrationId);
		expect(remote.calls).toEqual(['c1']);
	});

	it('is idempotent: repeating a sync creates no duplicates', async () => {
		remote.next = () =>
			result({
				fullSnapshot: true,
				upserts: [task('a'), task('b'), task('c', { tags: ['other'] })]
			});
		await syncIntegration(A, integrationId);
		await syncIntegration(A, integrationId);
		const refs = await db
			.select()
			.from(externalRefs)
			.where(eq(externalRefs.integrationId, integrationId));
		expect(refs.filter((r) => r.entityType === 'task')).toHaveLength(3);
		const rows = await db.select().from(tasks).where(eq(tasks.integrationId, integrationId));
		expect(rows).toHaveLength(3);
		expect(await listGoalTasks(A, goalId)).toHaveLength(2);
	});

	it('applies updates, completion and explicit deletions', async () => {
		remote.next = () =>
			result({
				upserts: [
					task('a', {
						title: 'renamed',
						status: 'completed',
						completedAt: new Date('2026-03-01T10:00:00Z')
					})
				],
				deletedExternalIds: ['b']
			});
		await syncIntegration(A, integrationId);
		const linked = await listGoalTasks(A, goalId);
		expect(linked.map((t) => [t.title, t.status])).toEqual([['renamed', 'completed']]);
	});

	it('a full snapshot soft-deletes missing OPEN tasks but keeps completed ones', async () => {
		remote.next = () => result({ fullSnapshot: true, upserts: [] });
		await syncIntegration(A, integrationId);
		expect((await listOpenTasks(A)).filter((t) => t.integrationId === integrationId)).toEqual([]);
		const rows = await db.select().from(tasks).where(eq(tasks.integrationId, integrationId));
		const completed = rows.find((r) => r.title === 'renamed')!;
		expect(completed.deletedAt).toBeNull(); // completed survives the sweep
	});

	it('a deleted task that reappears is restored', async () => {
		remote.next = () => result({ upserts: [task('b', { title: 'back' })] });
		await syncIntegration(A, integrationId);
		expect((await listGoalTasks(A, goalId)).map((t) => t.title)).toContain('back');
	});
});

describe('failures', () => {
	it('rate limit: retries after Retry-After, not counted as a hard failure', async () => {
		remote.next = () => {
			throw new ProviderRateLimitError(120);
		};
		const before = Date.now();
		expect(await syncIntegration(A, integrationId)).toBe('error');
		const i = (await getIntegration(A, integrationId))!;
		expect(i.lastError).toBe('rate_limited');
		const wait = i.nextSyncAt!.getTime() - before;
		expect(wait).toBeGreaterThanOrEqual(120_000);
		expect(wait).toBeLessThan(140_000);
	});

	it('generic error: backoff grows with consecutive failures; success resets', async () => {
		remote.next = () => {
			throw new Error('boom');
		};
		await syncIntegration(A, integrationId);
		const first = (await getIntegration(A, integrationId))!;
		await syncIntegration(A, integrationId);
		const second = (await getIntegration(A, integrationId))!;
		expect(second.failureCount).toBe(first.failureCount + 1);
		expect(second.lastError).toBe('boom');

		remote.next = () => result({});
		await syncIntegration(A, integrationId);
		expect((await getIntegration(A, integrationId))!.failureCount).toBe(0);
	});

	it('auth error stops automatic retries until new credentials', async () => {
		remote.next = () => {
			throw new ProviderAuthError();
		};
		await syncIntegration(A, integrationId);
		const i = (await getIntegration(A, integrationId))!;
		expect(i.nextSyncAt).toBeNull();
		expect(i.lastError).toBe('auth');
	});

	it('a held lease makes a concurrent sync back off ("busy")', async () => {
		remote.next = () => result({});
		expect(await acquireLease(A.userId, integrationId)).toBe(true);
		expect(await acquireLease(A.userId, integrationId)).toBe(false);
		expect(await syncIntegration(A, integrationId)).toBe('busy');
		await db
			.update(integrations)
			.set({ leaseUntil: null })
			.where(eq(integrations.id, integrationId));
		expect(await syncIntegration(A, integrationId)).toBe('ok');
	});
});

describe('isolation', () => {
	it("B sees none of A's tasks, containers or links, and cannot attach rules to A's goal", async () => {
		expect(await listOpenTasks(B)).toEqual([]);
		expect(await listContainers(B)).toEqual([]);
		expect(await listGoalTasks(B, goalId)).toEqual([]);
		const bIntegration = await createIntegration(B, {
			providerId: 'stub',
			label: 'b',
			authType: 'none'
		});
		await expect(
			addRule(B, {
				goalId,
				integrationId: bIntegration,
				ruleType: 'label',
				params: { label: 'exam' }
			})
		).rejects.toThrow(/not found/);
		await expect(
			addRule(B, {
				goalId: (await createGoal(B, { type: 'area', title: 'b' })).id,
				integrationId,
				ruleType: 'label',
				params: {}
			})
		).rejects.toThrow(/not found/);
		await expect(syncIntegration(B, integrationId)).resolves.toBe('busy'); // not B's: lease cannot be taken
	});

	it('phase rules must reference a phase of the same goal', async () => {
		await addPhase(A, goalId, { title: 'p1', dueDate: '2026-06-01' });
		const [phase] = await listPhases(A, goalId);
		const other = (await createGoal(A, { type: 'project', title: 'Other' })).id;
		await expect(
			addRule(A, {
				goalId: other,
				phaseId: phase.id,
				integrationId,
				ruleType: 'label',
				params: { label: 'x' }
			})
		).rejects.toThrow(/phase not found/);
	});
});
