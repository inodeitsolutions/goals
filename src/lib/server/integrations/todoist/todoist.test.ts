import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ProviderAuthError, ProviderRateLimitError, ProviderRecurringError } from '../sdk';
import { TODOIST_BASE } from './client';
import { todoist } from './index';
import { mapItem } from './map';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const provider = (token: string | null = 'tok') =>
	todoist.createProvider({ config: {}, credentials: token ? { token } : null, timezone: 'UTC' });

const item = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	content: `task ${id}`,
	project_id: 'p1',
	section_id: null,
	labels: ['goal-exam'],
	priority: 3,
	due: { date: '2026-03-01' },
	checked: false,
	...over
});

const FULL = {
	sync_token: 'T1',
	full_sync: true,
	items: [
		item('1'),
		item('2', { due: { date: '2026-03-02T09:00:00' }, section_id: 's1', priority: 4 })
	],
	projects: [
		{ id: 'p1', name: 'Exam', parent_id: null },
		{ id: 'p2', name: 'Old', is_archived: true }
	],
	sections: [{ id: 's1', name: 'Week 1', project_id: 'p1' }],
	labels: [{ id: 'l1', name: 'goal-exam' }]
};

function mockFull(
	syncBodies: unknown[] = [],
	completed: Record<string, unknown>[] = [{ items: [] }]
) {
	let page = 0;
	server.use(
		http.post(`${TODOIST_BASE}/sync`, async ({ request }) => {
			syncBodies.push(await request.json());
			expect(request.headers.get('Authorization')).toBe('Bearer tok');
			return HttpResponse.json(FULL);
		}),
		http.get(`${TODOIST_BASE}/tasks/completed/by_completion_date`, () =>
			HttpResponse.json(completed[Math.min(page++, completed.length - 1)] as never)
		)
	);
}

describe('todoist sync', () => {
	it('first sync: maps tasks, containers and asks for everything with sync_token "*"', async () => {
		const bodies: unknown[] = [];
		mockFull(bodies);
		const r = await provider().tasks!.syncTasks(null);

		expect(bodies[0]).toMatchObject({ sync_token: '*' });
		expect((bodies[0] as { resource_types: string[] }).resource_types).toEqual([
			'items',
			'projects',
			'sections',
			'labels'
		]);
		expect(r.fullSnapshot).toBe(true);
		expect(r.nextCursor).toBe('T1');

		const [a, b] = r.upserts;
		expect(a).toMatchObject({
			externalId: '1',
			title: 'task 1',
			status: 'open',
			dueDate: '2026-03-01',
			priority: 3,
			containerIds: ['project:p1'],
			tags: ['goal-exam'],
			url: 'https://app.todoist.com/app/task/1'
		});
		expect(b).toMatchObject({
			dueDate: '2026-03-02',
			priority: 4,
			containerIds: ['project:p1', 'section:s1']
		});

		expect(r.containers.map((c) => [c.kind, c.externalId, c.name])).toEqual([
			['project', 'p1', 'Exam'],
			['section', 's1', 'Week 1'],
			['label', 'goal-exam', 'goal-exam']
		]);
		expect(r.deletedContainers).toEqual([{ kind: 'project', externalId: 'p2' }]); // archived
	});

	it('first sync also backfills completed tasks, following the cursor', async () => {
		mockFull(
			[],
			[
				{ items: [item('c1', { completed_at: '2026-02-20T10:00:00Z' })], next_cursor: 'N1' },
				{ items: [item('c2', { completed_at: '2026-02-21T10:00:00Z' })] }
			]
		);
		const r = await provider().tasks!.syncTasks(null);
		const done = r.upserts.filter((t) => t.status === 'completed');
		expect(done.map((t) => t.externalId)).toEqual(['c1', 'c2']);
		expect(done[0].completedAt?.toISOString()).toBe('2026-02-20T10:00:00.000Z');
	});

	it('incremental sync: sends the cursor, maps checked -> completed and is_deleted -> deletion', async () => {
		const bodies: unknown[] = [];
		server.use(
			http.post(`${TODOIST_BASE}/sync`, async ({ request }) => {
				bodies.push(await request.json());
				return HttpResponse.json({
					sync_token: 'T2',
					full_sync: false,
					items: [
						item('1', { checked: true, completed_at: '2026-03-01T08:00:00Z' }),
						item('2', { is_deleted: true }),
						item('3', { content: 'renamed' })
					]
				});
			})
		);
		const r = await provider().tasks!.syncTasks('T1');
		expect(bodies[0]).toMatchObject({ sync_token: 'T1' });
		expect(r.fullSnapshot).toBe(false);
		expect(r.nextCursor).toBe('T2');
		expect(r.deletedExternalIds).toEqual(['2']);
		expect(r.upserts.map((t) => [t.externalId, t.status, t.title])).toEqual([
			['1', 'completed', 'task 1'],
			['3', 'open', 'renamed']
		]);
	});
});

describe('todoist errors', () => {
	it('401 -> auth error (no retry loop)', async () => {
		server.use(http.post(`${TODOIST_BASE}/sync`, () => new HttpResponse('nope', { status: 401 })));
		await expect(provider().tasks!.syncTasks(null)).rejects.toBeInstanceOf(ProviderAuthError);
	});
	it('429 -> rate limit error carrying Retry-After', async () => {
		server.use(
			http.post(
				`${TODOIST_BASE}/sync`,
				() => new HttpResponse('slow down', { status: 429, headers: { 'Retry-After': '7' } })
			)
		);
		await expect(provider().tasks!.syncTasks(null)).rejects.toMatchObject({ retryAfterSec: 7 });
		await expect(provider().tasks!.syncTasks(null)).rejects.toBeInstanceOf(ProviderRateLimitError);
	});
	it('5xx -> plain error without the response body', async () => {
		server.use(
			http.post(
				`${TODOIST_BASE}/sync`,
				() => new HttpResponse('secret task titles', { status: 502 })
			)
		);
		const err = (await provider()
			.tasks!.syncTasks(null)
			.catch((e: unknown) => e)) as Error;
		expect(err.message).toBe('todoist http 502');
	});
	it('verify() checks the token', async () => {
		server.use(http.get(`${TODOIST_BASE}/projects`, () => HttpResponse.json({ results: [] })));
		await expect(provider().verify!()).resolves.toBeUndefined();
		server.use(http.get(`${TODOIST_BASE}/projects`, () => new HttpResponse(null, { status: 401 })));
		await expect(provider().verify!()).rejects.toBeInstanceOf(ProviderAuthError);
	});
	it('refuses to run without a token', async () => {
		await expect(provider(null).tasks!.syncTasks(null)).rejects.toThrow('missing token');
	});
});

describe('todoist rule types', () => {
	const rule = (id: string) => todoist.manifest.ruleTypes.find((r) => r.id === id)!;
	const task = (over: Partial<{ id: string; containerIds: string[]; tags: string[] }>) => ({
		id: 'x',
		title: 't',
		status: 'open' as const,
		dueDate: null,
		priority: 1 as const,
		completedAt: null,
		containerIds: [] as string[],
		tags: [] as string[],
		url: null,
		...over
	});

	it('project / section / label / task matching', () => {
		expect(rule('project').match(task({ containerIds: ['project:p1'] }), { projectId: 'p1' })).toBe(
			true
		);
		expect(rule('project').match(task({ containerIds: ['section:p1'] }), { projectId: 'p1' })).toBe(
			false
		);
		expect(
			rule('section').match(task({ containerIds: ['project:p1', 'section:s1'] }), {
				sectionId: 's1'
			})
		).toBe(true);
		expect(rule('label').match(task({ tags: ['Goal-Exam'] }), { label: 'goal-exam' })).toBe(true);
		expect(rule('label').match(task({ tags: ['other'] }), { label: 'goal-exam' })).toBe(false);
		expect(rule('task').match(task({ id: 'abc' }), { taskId: 'abc' })).toBe(true);
		expect(rule('task').match(task({ id: 'abd' }), { taskId: 'abc' })).toBe(false);
	});

	it('new tasks are shaped to satisfy the rule', () => {
		const d = { title: 'n', containerIds: [] as string[], tags: [] as string[] };
		const withProject = rule('project').applyToNewTask!({ projectId: 'p1' }, d);
		expect(rule('project').match(task(withProject), { projectId: 'p1' })).toBe(true);
		const withLabel = rule('label').applyToNewTask!({ label: 'goal-exam' }, d);
		expect(rule('label').match(task(withLabel), { label: 'goal-exam' })).toBe(true);
	});
});

describe('todoist writes', () => {
	const draft = (
		over: Partial<{
			title: string;
			containerIds: string[];
			tags: string[];
			priority: 1 | 2 | 3 | 4;
			dueDate: string;
		}> = {}
	) => ({
		title: 'Learn chapter 3',
		containerIds: ['project:p1'],
		tags: ['goal-exam'],
		priority: 3 as const,
		dueDate: '2026-11-10',
		...over
	});

	it('creates a task in the rule project with labels, priority and due date', async () => {
		let body: Record<string, unknown> = {};
		server.use(
			http.post(`${TODOIST_BASE}/tasks`, async ({ request }) => {
				expect(request.headers.get('Authorization')).toBe('Bearer tok');
				body = (await request.json()) as Record<string, unknown>;
				return HttpResponse.json({
					id: '77',
					content: 'Learn chapter 3',
					project_id: 'p1',
					labels: ['goal-exam'],
					priority: 3,
					due: { date: '2026-11-10' }
				});
			})
		);
		const t = await provider().tasks!.createTask!(draft());
		expect(body).toEqual({
			content: 'Learn chapter 3',
			project_id: 'p1',
			labels: ['goal-exam'],
			priority: 3,
			due_date: '2026-11-10'
		});
		expect(t).toMatchObject({
			externalId: '77',
			status: 'open',
			dueDate: '2026-11-10',
			containerIds: ['project:p1'],
			tags: ['goal-exam']
		});
	});

	it('a section-only target looks up the section project first', async () => {
		let body: Record<string, unknown> = {};
		server.use(
			http.get(`${TODOIST_BASE}/sections/s1`, () =>
				HttpResponse.json({ id: 's1', project_id: 'p9' })
			),
			http.post(`${TODOIST_BASE}/tasks`, async ({ request }) => {
				body = (await request.json()) as Record<string, unknown>;
				return HttpResponse.json({ id: '78', content: 'x', project_id: 'p9', section_id: 's1' });
			})
		);
		const t = await provider().tasks!.createTask!(
			draft({ containerIds: ['section:s1'], tags: [] })
		);
		expect(body).toMatchObject({ project_id: 'p9', section_id: 's1' });
		expect(body).not.toHaveProperty('labels');
		expect(t.containerIds).toEqual(expect.arrayContaining(['project:p9', 'section:s1']));
	});

	it('keeps the requested container/labels when the response omits them', async () => {
		server.use(
			http.post(`${TODOIST_BASE}/tasks`, () => HttpResponse.json({ id: '79', content: 'x' }))
		);
		const t = await provider().tasks!.createTask!(draft());
		expect(t.containerIds).toEqual(['project:p1']);
		expect(t.tags).toEqual(['goal-exam']);
	});

	it('completes a task via /close (empty 204 response)', async () => {
		let hit = '';
		server.use(
			http.post(`${TODOIST_BASE}/tasks/:id/close`, ({ params }) => {
				hit = String(params.id);
				return new HttpResponse(null, { status: 204 });
			})
		);
		await expect(provider().tasks!.completeTask!('123')).resolves.toBeUndefined();
		expect(hit).toBe('123');
	});

	it('write errors map like reads (401 auth, 429 rate limit)', async () => {
		server.use(http.post(`${TODOIST_BASE}/tasks`, () => new HttpResponse(null, { status: 401 })));
		await expect(provider().tasks!.createTask!(draft())).rejects.toBeInstanceOf(ProviderAuthError);
		server.use(
			http.post(
				`${TODOIST_BASE}/tasks/:id/close`,
				() => new HttpResponse(null, { status: 429, headers: { 'Retry-After': '3' } })
			)
		);
		await expect(provider().tasks!.completeTask!('1')).rejects.toBeInstanceOf(
			ProviderRateLimitError
		);
	});

	it('advertises create, complete, reschedule and estimate', () => {
		expect(todoist.manifest.taskFeatures).toEqual({
			create: true,
			complete: true,
			reschedule: true,
			estimate: true
		});
	});

	it('sets and clears a duration in minutes', async () => {
		const posted: unknown[] = [];
		server.use(
			http.post(`${TODOIST_BASE}/tasks/:id`, async ({ request, params }) => {
				posted.push([params.id, await request.json()]);
				return HttpResponse.json(item(String(params.id)));
			})
		);
		const t = provider().tasks!;
		await t.setTaskDuration!('7', 45);
		await t.setTaskDuration!('7', null);
		expect(posted).toEqual([
			['7', { duration: 45, duration_unit: 'minute' }],
			['7', { duration: null, duration_unit: null }]
		]);
	});

	it('reads minute durations and skips day durations', () => {
		expect(
			mapItem({ id: '1', content: 'a', duration: { amount: 30, unit: 'minute' } }).durationMin
		).toBe(30);
		expect(
			mapItem({ id: '2', content: 'b', duration: { amount: 2, unit: 'day' } }).durationMin
		).toBeNull();
		expect(mapItem({ id: '3', content: 'c' }).durationMin).toBeNull();
	});

	it('reschedules: reads the task, then posts the new due day', async () => {
		const posted: unknown[] = [];
		const dues: Record<string, unknown> = {
			plain: { date: '2026-11-10' },
			timed: { date: '2026-11-10T09:30:00' },
			utc: { date: '2026-11-10T08:00:00Z' },
			none: null,
			repeat: { date: '2026-11-10', is_recurring: true }
		};
		server.use(
			http.get(`${TODOIST_BASE}/tasks/:id`, ({ params }) =>
				HttpResponse.json(item(String(params.id), { due: dues[String(params.id)] }))
			),
			http.post(`${TODOIST_BASE}/tasks/:id`, async ({ request, params }) => {
				posted.push([params.id, await request.json()]);
				return HttpResponse.json(item(String(params.id)));
			})
		);
		const t = provider().tasks!;
		await t.rescheduleTask!('plain', '2026-11-20');
		await t.rescheduleTask!('timed', '2026-11-20');
		await t.rescheduleTask!('utc', '2026-11-20');
		await t.rescheduleTask!('none', '2026-11-20');
		await t.rescheduleTask!('plain', null);
		expect(posted).toEqual([
			['plain', { due_date: '2026-11-20' }],
			['timed', { due_string: '2026-11-20 09:30', due_lang: 'en' }],
			['utc', { due_datetime: '2026-11-20T08:00:00Z' }],
			['none', { due_date: '2026-11-20' }],
			['plain', { due_string: 'no date' }]
		]);
		await expect(t.rescheduleTask!('repeat', '2026-11-20')).rejects.toBeInstanceOf(
			ProviderRecurringError
		);
		expect(posted).toHaveLength(5);
	});
});
