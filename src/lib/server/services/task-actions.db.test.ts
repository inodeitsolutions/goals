import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
	ProviderAuthError,
	ProviderRateLimitError,
	ProviderRecurringError,
	type TaskDraft,
	type TaskInput
} from '../integrations/sdk';

const remote = vi.hoisted(() => ({
	created: [] as unknown[],
	completed: [] as string[],
	moved: [] as [string, string | null][],
	estimated: [] as [string, number | null][],
	failWith: null as null | Error,
	features: { create: true, complete: true, reschedule: true, estimate: true } as Record<
		string,
		boolean
	>
}));

vi.mock('../integrations/registry', async () => {
	const { z } = await import('zod');
	const labelRule = {
		id: 'label',
		input: { kind: 'container', param: 'label', containerKind: 'label' },
		paramsSchema: z.object({ label: z.string() }),
		describe: (p: { label: string }) => p.label,
		match: (t: { tags: string[] }, p: { label: string }) => t.tags.includes(p.label),
		applyToNewTask: (p: { label: string }, d: TaskDraft) => ({ ...d, tags: [...d.tags, p.label] })
	};
	const taskRule = {
		id: 'task',
		input: { kind: 'task', param: 'taskId' },
		paramsSchema: z.object({ taskId: z.string() }),
		describe: () => 'task',
		match: (t: { id: string }, p: { taskId: string }) => t.id === p.taskId
		// no applyToNewTask: cannot create tasks from this rule
	};
	const mod = {
		manifest: {
			id: 'stub',
			name: 'Stub',
			version: '1',
			capabilities: ['tasks'],
			auth: { type: 'none' },
			configSchema: z.object({}),
			get taskFeatures() {
				return remote.features;
			},
			ruleTypes: [labelRule, taskRule]
		},
		createProvider: () => ({
			tasks: {
				syncTasks: async () => ({
					upserts: [],
					deletedExternalIds: [],
					containers: [],
					deletedContainers: [],
					fullSnapshot: false,
					nextCursor: null
				}),
				createTask: async (draft: TaskDraft): Promise<TaskInput> => {
					if (remote.failWith) throw remote.failWith;
					remote.created.push(draft);
					return {
						externalId: `new-${remote.created.length}`,
						title: draft.title,
						status: 'open',
						dueDate: draft.dueDate ?? null,
						priority: draft.priority ?? 1,
						completedAt: null,
						containerIds: draft.containerIds,
						tags: draft.tags,
						url: null
					};
				},
				completeTask: async (id: string) => {
					if (remote.failWith) throw remote.failWith;
					remote.completed.push(id);
				},
				rescheduleTask: async (id: string, day: string | null) => {
					if (remote.failWith) throw remote.failWith;
					remote.moved.push([id, day]);
				},
				setTaskDuration: async (id: string, minutes: number | null) => {
					if (remote.failWith) throw remote.failWith;
					remote.estimated.push([id, minutes]);
				}
			}
		})
	};
	return { getModule: (id: string) => (id === 'stub' ? mod : undefined), listModules: () => [mod] };
});

const { createUser } = await import('../repos/users');
const { createGoal, addPhase, listPhases } = await import('../repos/goals');
const { createIntegration } = await import('../repos/integrations');
const { addRule, listRules, listGoalTasks, getTaskWithRef } = await import('../repos/tasks');
const { rebuildLinks } = await import('./links');
const { createTaskFromRule, completeTask, estimateTask, rescheduleTask } =
	await import('./task-actions');
const { db } = await import('../db');
const { tasks } = await import('../db/schema');

let A: { userId: string };
let B: { userId: string };
let integrationId: string;
let goalId: string;
let goalRule: string;
let phaseRule: string;
let phaseId: string;
let taskRuleId: string;

beforeAll(async () => {
	const stamp = Date.now();
	A = { userId: (await createUser({ email: `ta-${stamp}@t.dev`, password: 'passw0rd-A!' })).id };
	B = { userId: (await createUser({ email: `tb-${stamp}@t.dev`, password: 'passw0rd-B!' })).id };
	integrationId = await createIntegration(A, { providerId: 'stub', label: 's', authType: 'none' });
	goalId = (await createGoal(A, { type: 'project', title: 'Exam' })).id;
	await addPhase(A, goalId, { title: 'Ch1', dueDate: '2026-12-01' });
	phaseId = (await listPhases(A, goalId))[0].id;
	await addRule(A, { goalId, integrationId, ruleType: 'label', params: { label: 'goal-exam' } });
	await addRule(A, {
		goalId,
		phaseId,
		integrationId,
		ruleType: 'label',
		params: { label: 'goal-exam-ch1' }
	});
	await addRule(A, { goalId, integrationId, ruleType: 'task', params: { taskId: 'x' } });
	const rules = await listRules(A, goalId);
	goalRule = rules.find((r) => r.ruleType === 'label' && !r.phaseId)!.id;
	phaseRule = rules.find((r) => r.phaseId)!.id;
	taskRuleId = rules.find((r) => r.ruleType === 'task')!.id;
});

describe('createTaskFromRule', () => {
	it('shapes the draft by the rule, stores the task and links it to the goal', async () => {
		const r = await createTaskFromRule(A, {
			ruleId: goalRule,
			title: 'Read ch.2',
			dueDate: '2026-11-20',
			priority: 3
		});
		expect(r).toEqual({ ok: true });
		expect(remote.created.at(-1)).toMatchObject({
			title: 'Read ch.2',
			tags: ['goal-exam'],
			dueDate: '2026-11-20',
			priority: 3
		});
		const linked = await listGoalTasks(A, goalId);
		expect(linked.map((t) => [t.title, t.phaseId, t.dueDate])).toEqual([
			['Read ch.2', null, '2026-11-20']
		]);
	});

	it('a phase rule attributes the new task to that phase', async () => {
		await createTaskFromRule(A, { ruleId: phaseRule, title: 'Do exercises' });
		const t = (await listGoalTasks(A, goalId)).find((x) => x.title === 'Do exercises')!;
		expect(t.phaseId).toBe(phaseId);
	});

	it('refuses rules that cannot place a new task, and providers without create support', async () => {
		expect(await createTaskFromRule(A, { ruleId: taskRuleId, title: 'x' })).toEqual({
			ok: false,
			error: 'unsupported'
		});
		remote.features = { create: false, complete: true, reschedule: true };
		expect(await createTaskFromRule(A, { ruleId: goalRule, title: 'x' })).toEqual({
			ok: false,
			error: 'unsupported'
		});
		remote.features = { create: true, complete: true, reschedule: true, estimate: true };
	});

	it('maps provider failures to safe error codes and stores nothing', async () => {
		const before = (await listGoalTasks(A, goalId)).length;
		remote.failWith = new ProviderAuthError();
		expect(await createTaskFromRule(A, { ruleId: goalRule, title: 'x' })).toEqual({
			ok: false,
			error: 'auth'
		});
		remote.failWith = new ProviderRateLimitError(5);
		expect(await createTaskFromRule(A, { ruleId: goalRule, title: 'x' })).toEqual({
			ok: false,
			error: 'rate_limited'
		});
		remote.failWith = new Error('secret task title leaked');
		expect(await createTaskFromRule(A, { ruleId: goalRule, title: 'x' })).toEqual({
			ok: false,
			error: 'failed'
		});
		remote.failWith = null;
		expect((await listGoalTasks(A, goalId)).length).toBe(before);
	});

	it("B cannot create tasks through A's rule", async () => {
		const n = remote.created.length;
		expect(await createTaskFromRule(B, { ruleId: goalRule, title: 'hack' })).toEqual({
			ok: false,
			error: 'not_found'
		});
		expect(remote.created.length).toBe(n);
	});
});

describe('rescheduleTask', () => {
	let taskId: string;
	beforeAll(async () => {
		const r = await createTaskFromRule(A, {
			ruleId: goalRule,
			title: 'Move me',
			dueDate: '2026-11-20'
		});
		expect(r.ok).toBe(true);
		taskId = (await listGoalTasks(A, goalId)).find((t) => t.title === 'Move me')!.id;
	});
	const due = async () => (await listGoalTasks(A, goalId)).find((t) => t.id === taskId)!.dueDate;

	it('moves the task at the provider and mirrors the day locally', async () => {
		expect(await rescheduleTask(A, taskId, '2026-11-25')).toEqual({ ok: true });
		const ext = (await getTaskWithRef(A, taskId))!.externalId;
		expect(remote.moved.at(-1)).toEqual([ext, '2026-11-25']);
		expect(await due()).toBe('2026-11-25');
		expect(await rescheduleTask(A, taskId, null)).toEqual({ ok: true });
		expect(await due()).toBeNull();
	});

	it('skips a no-op, refuses recurring tasks, other users and unsupported sources', async () => {
		const n = remote.moved.length;
		expect(await rescheduleTask(A, taskId, null)).toEqual({ ok: true });
		expect(remote.moved.length).toBe(n);

		remote.failWith = new ProviderRecurringError();
		expect(await rescheduleTask(A, taskId, '2026-12-01')).toEqual({
			ok: false,
			error: 'recurring'
		});
		remote.failWith = null;
		expect(await due()).toBeNull();

		expect(await rescheduleTask(B, taskId, '2026-12-01')).toEqual({
			ok: false,
			error: 'not_found'
		});
		remote.features = { create: true, complete: true, reschedule: false };
		expect(await rescheduleTask(A, taskId, '2026-12-01')).toEqual({
			ok: false,
			error: 'unsupported'
		});
		remote.features = { create: true, complete: true, reschedule: true, estimate: true };
	});
});

describe('estimateTask', () => {
	let taskId: string;
	beforeAll(async () => {
		await createTaskFromRule(A, { ruleId: goalRule, title: 'Estimate me' });
		taskId = (await listGoalTasks(A, goalId)).find((t) => t.title === 'Estimate me')!.id;
	});
	const minutes = async () =>
		(await listGoalTasks(A, goalId)).find((t) => t.id === taskId)!.durationMin;

	it('sets and clears the estimate at the provider and mirrors it', async () => {
		const ext = (await getTaskWithRef(A, taskId))!.externalId;
		expect(await estimateTask(A, taskId, 45)).toEqual({ ok: true });
		expect(remote.estimated.at(-1)).toEqual([ext, 45]);
		expect(await minutes()).toBe(45);
		expect(await estimateTask(A, taskId, null)).toEqual({ ok: true });
		expect(await minutes()).toBeNull();
	});

	it('skips a no-op and refuses other users, failures and unsupported sources', async () => {
		const n = remote.estimated.length;
		expect(await estimateTask(A, taskId, null)).toEqual({ ok: true });
		expect(remote.estimated.length).toBe(n);
		expect(await estimateTask(B, taskId, 30)).toEqual({ ok: false, error: 'not_found' });

		remote.failWith = new Error('plan does not allow durations');
		expect(await estimateTask(A, taskId, 30)).toEqual({ ok: false, error: 'failed' });
		remote.failWith = null;
		expect(await minutes()).toBeNull();

		remote.features = { create: true, complete: true, reschedule: true, estimate: false };
		expect(await estimateTask(A, taskId, 30)).toEqual({ ok: false, error: 'unsupported' });
		remote.features = { create: true, complete: true, reschedule: true, estimate: true };
	});
});

describe('completeTask', () => {
	let taskId: string;
	beforeAll(async () => {
		taskId = (await listGoalTasks(A, goalId)).find((t) => t.title === 'Read ch.2')!.id;
	});

	it('completes at the provider with its external id and mirrors it locally', async () => {
		expect(await completeTask(A, taskId)).toEqual({ ok: true });
		const ext = (await getTaskWithRef(A, taskId))!;
		expect(remote.completed).toEqual([ext.externalId]);
		expect(ext.task.status).toBe('completed');
		expect(ext.task.completedAt).toBeInstanceOf(Date);
	});

	it('is idempotent: a completed task is not sent again', async () => {
		await completeTask(A, taskId);
		expect(remote.completed).toHaveLength(1);
	});

	it('failure leaves the task open', async () => {
		const other = (await listGoalTasks(A, goalId)).find((t) => t.title === 'Do exercises')!;
		remote.failWith = new ProviderRateLimitError(1);
		expect(await completeTask(A, other.id)).toEqual({ ok: false, error: 'rate_limited' });
		remote.failWith = null;
		const [row] = await db.select().from(tasks).where(eq(tasks.id, other.id));
		expect(row.status).toBe('open');
	});

	it('unsupported providers and foreign tasks are refused', async () => {
		const other = (await listGoalTasks(A, goalId)).find((t) => t.title === 'Do exercises')!;
		remote.features = { create: true, complete: false };
		expect(await completeTask(A, other.id)).toEqual({ ok: false, error: 'unsupported' });
		remote.features = { create: true, complete: true };
		expect(await completeTask(B, other.id)).toEqual({ ok: false, error: 'not_found' });
		expect(await completeTask(A, 'does-not-exist')).toEqual({ ok: false, error: 'not_found' });
	});

	it('a completed task stays linked after relinking', async () => {
		await rebuildLinks(A, integrationId);
		expect(
			(await listGoalTasks(A, goalId)).some((t) => t.id === taskId && t.status === 'completed')
		).toBe(true);
	});
});
