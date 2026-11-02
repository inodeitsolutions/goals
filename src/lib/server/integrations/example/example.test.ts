import { describe, expect, it } from 'vitest';
import { example } from './index';

const provider = example.createProvider({ config: {}, credentials: null, timezone: 'UTC' });

describe('example integration (SDK contract)', () => {
	it('declares a consistent manifest', () => {
		const m = example.manifest;
		expect(m.capabilities).toContain('tasks');
		expect(provider.tasks).toBeDefined();
		expect(provider.metrics?.fetchEntries).toBeDefined();
		expect(m.taskFeatures).toEqual({ create: true, complete: true });
		expect(m.configSchema.safeParse({}).success).toBe(true);
	});

	it('syncs tasks with stable external ids', async () => {
		const a = await provider.tasks!.syncTasks(null);
		const b = await provider.tasks!.syncTasks(a.nextCursor);
		expect(a.upserts.map((t) => t.externalId)).toEqual(b.upserts.map((t) => t.externalId));
	});

	it('rule matches tasks and shapes new tasks to satisfy the rule', async () => {
		const rule = example.manifest.ruleTypes[0];
		const params = rule.paramsSchema.parse({ label: 'exam' });
		const { upserts } = await provider.tasks!.syncTasks(null);
		const asTask = (t: (typeof upserts)[number]) => ({ ...t, id: t.externalId });
		expect(upserts.every((t) => rule.match(asTask(t), params))).toBe(true);
		expect(rule.match({ ...asTask(upserts[0]), tags: [] }, params)).toBe(false);

		const draft = rule.applyToNewTask!(params, { title: 'x', containerIds: [], tags: [] });
		const created = await provider.tasks!.createTask!(draft);
		expect(rule.match(asTask(created), params)).toBe(true);
	});

	it('completes tasks', async () => {
		await provider.tasks!.completeTask!('t1');
		const { upserts } = await provider.tasks!.syncTasks(null);
		expect(upserts.find((t) => t.externalId === 't1')?.status).toBe('completed');
	});
});
