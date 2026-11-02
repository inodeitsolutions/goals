import { z } from 'zod';
import type { RuleTypeDef, IntegrationModule, TaskInput } from '../sdk';

/**
 * Minimal template integration with fixed in-memory data. Copy this folder when adding a real
 * integration (see docs/ADDING_AN_INTEGRATION.md). Also used by the SDK contract tests.
 */
const configSchema = z.object({ label: z.string().default('example') });

const labelRule: RuleTypeDef<{ label: string }> = {
	id: 'label',
	input: { kind: 'container', param: 'label', containerKind: 'label' },
	paramsSchema: z.object({ label: z.string().min(1) }),
	describe: (p) => `label ${p.label}`,
	match: (task, p) => task.tags.includes(p.label),
	applyToNewTask: (p, draft) => ({ ...draft, tags: [...draft.tags, p.label] })
};

const FIXTURE: TaskInput[] = [
	{
		externalId: 't1',
		title: 'Read chapter 1',
		status: 'open',
		dueDate: '2026-03-01',
		priority: 2,
		completedAt: null,
		containerIds: [],
		tags: ['exam'],
		url: null
	},
	{
		externalId: 't2',
		title: 'Read chapter 2',
		status: 'completed',
		dueDate: null,
		priority: 1,
		completedAt: new Date('2026-02-20T10:00:00Z'),
		containerIds: [],
		tags: ['exam'],
		url: null
	}
];

export const example: IntegrationModule = {
	manifest: {
		id: 'example',
		name: 'Example',
		version: '1.0.0',
		capabilities: ['tasks', 'metrics'],
		auth: { type: 'none' },
		configSchema,
		taskFeatures: { create: true, complete: true },
		ruleTypes: [labelRule]
	},
	createProvider: () => {
		const tasks = FIXTURE.map((t) => ({ ...t }));
		return {
			tasks: {
				syncTasks: async () => ({
					upserts: tasks,
					deletedExternalIds: [],
					containers: [{ externalId: 'exam', kind: 'label', name: 'exam' }],
					deletedContainers: [],
					fullSnapshot: true,
					nextCursor: 'done'
				}),
				createTask: async (draft) => {
					const t: TaskInput = {
						externalId: `t${tasks.length + 1}`,
						title: draft.title,
						status: 'open',
						dueDate: draft.dueDate ?? null,
						priority: draft.priority ?? 1,
						completedAt: null,
						containerIds: draft.containerIds,
						tags: draft.tags,
						url: null
					};
					tasks.push(t);
					return t;
				},
				completeTask: async (id) => {
					const t = tasks.find((x) => x.externalId === id);
					if (t) {
						t.status = 'completed';
						t.completedAt = new Date();
					}
				}
			},
			metrics: {
				fetchEntries: async () => [
					{
						catalogKey: 'body.weight',
						measuredAt: new Date('2026-02-01T07:00:00Z'),
						value: 91.2,
						externalId: 'w1'
					}
				]
			}
		};
	}
};
