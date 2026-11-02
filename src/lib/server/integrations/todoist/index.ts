import { z } from 'zod';
import type { IntegrationModule, RuleTypeDef, TaskInput } from '../sdk';
import { TodoistClient } from './client';
import {
	isDeleted,
	mapContainers,
	mapItem,
	projectKey,
	sectionKey,
	type TdItem,
	type TdLabel,
	type TdProject,
	type TdSection
} from './map';

/** How far back the first sync looks for completed tasks (API allows up to ~3 months per call). */
const COMPLETED_BACKFILL_DAYS = 89;
const MAX_COMPLETED_PAGES = 25;

const projectRule: RuleTypeDef<{ projectId: string }> = {
	id: 'project',
	input: { kind: 'container', param: 'projectId', containerKind: 'project' },
	paramsSchema: z.object({ projectId: z.string().min(1) }),
	describe: (p) => `project ${p.projectId}`,
	match: (t, p) => t.containerIds.includes(projectKey(p.projectId)),
	applyToNewTask: (p, d) => ({ ...d, containerIds: [...d.containerIds, projectKey(p.projectId)] })
};

const sectionRule: RuleTypeDef<{ sectionId: string }> = {
	id: 'section',
	input: { kind: 'container', param: 'sectionId', containerKind: 'section' },
	paramsSchema: z.object({ sectionId: z.string().min(1) }),
	describe: (p) => `section ${p.sectionId}`,
	match: (t, p) => t.containerIds.includes(sectionKey(p.sectionId)),
	applyToNewTask: (p, d) => ({ ...d, containerIds: [...d.containerIds, sectionKey(p.sectionId)] })
};

const labelRule: RuleTypeDef<{ label: string }> = {
	id: 'label',
	input: { kind: 'container', param: 'label', containerKind: 'label' },
	paramsSchema: z.object({ label: z.string().min(1) }),
	describe: (p) => `@${p.label}`,
	// Todoist label names are case-insensitive.
	match: (t, p) => t.tags.some((x) => x.toLowerCase() === p.label.toLowerCase()),
	applyToNewTask: (p, d) => ({ ...d, tags: [...d.tags, p.label] })
};

const taskRule: RuleTypeDef<{ taskId: string }> = {
	id: 'task',
	input: { kind: 'task', param: 'taskId' },
	paramsSchema: z.object({ taskId: z.string().min(1) }),
	describe: (p) => `task ${p.taskId}`,
	match: (t, p) => t.id === p.taskId
};

interface SyncResponse {
	sync_token: string;
	full_sync?: boolean;
	items?: TdItem[];
	projects?: TdProject[];
	sections?: TdSection[];
	labels?: TdLabel[];
}
interface CompletedPage {
	items?: TdItem[];
	next_cursor?: string | null;
}

export const todoist: IntegrationModule = {
	manifest: {
		id: 'todoist',
		name: 'Todoist',
		version: '1.0.0',
		capabilities: ['tasks'],
		auth: { type: 'api_token' },
		configSchema: z.object({}),
		taskFeatures: { create: true, complete: true },
		ruleTypes: [projectRule, sectionRule, labelRule, taskRule]
	},

	createProvider: (ctx) => {
		const token = ctx.credentials?.token;
		const client = new TodoistClient(token ?? '');
		const need = () => {
			if (!token) throw new Error('missing token');
		};

		return {
			verify: async () => {
				need();
				await client.request('GET', '/projects', { query: { limit: 1 } });
			},

			tasks: {
				syncTasks: async (cursor) => {
					need();
					const res = await client.request<SyncResponse>('POST', '/sync', {
						body: {
							sync_token: cursor ?? '*',
							resource_types: ['items', 'projects', 'sections', 'labels']
						}
					});
					const full = Boolean(res.full_sync) || cursor === null;

					const upserts: TaskInput[] = [];
					const deletedExternalIds: string[] = [];
					for (const item of res.items ?? []) {
						if (isDeleted(item)) deletedExternalIds.push(String(item.id));
						else upserts.push(mapItem(item));
					}

					// Active tasks come with the first sync; completed ones must be fetched separately.
					if (full) upserts.push(...(await fetchCompleted(client)));

					const { containers, deleted } = mapContainers(res);
					return {
						upserts,
						deletedExternalIds,
						containers,
						deletedContainers: deleted,
						fullSnapshot: full,
						nextCursor: res.sync_token
					};
				},

				createTask: async (draft) => {
					need();
					const project = draft.containerIds
						.find((c) => c.startsWith('project:'))
						?.slice('project:'.length);
					const section = draft.containerIds
						.find((c) => c.startsWith('section:'))
						?.slice('section:'.length);
					let projectId = project;
					if (section && !project) {
						// A section-only target: Todoist wants the project too, so look it up.
						const sec = await client.request<{ project_id?: string }>(
							'GET',
							`/sections/${encodeURIComponent(section)}`
						);
						projectId = sec.project_id;
					}
					const created = await client.request<TdItem>('POST', '/tasks', {
						body: {
							content: draft.title,
							description: draft.description,
							project_id: projectId,
							section_id: section,
							labels: draft.tags.length ? draft.tags : undefined,
							priority: draft.priority,
							due_date: draft.dueDate ?? undefined
						}
					});
					const mapped = mapItem(created);
					// Keep what we asked for even if the response is sparse, so the rule still matches.
					return {
						...mapped,
						containerIds: [...new Set([...mapped.containerIds, ...draft.containerIds])],
						tags: [...new Set([...mapped.tags, ...draft.tags])]
					};
				},

				completeTask: async (externalId) => {
					need();
					await client.request('POST', `/tasks/${encodeURIComponent(externalId)}/close`);
				}
			}
		};
	}
};

async function fetchCompleted(client: TodoistClient): Promise<TaskInput[]> {
	const until = new Date();
	const since = new Date(until.getTime() - COMPLETED_BACKFILL_DAYS * 86_400_000);
	const out: TaskInput[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < MAX_COMPLETED_PAGES; page++) {
		const res: CompletedPage = await client.request('GET', '/tasks/completed/by_completion_date', {
			query: { since: since.toISOString(), until: until.toISOString(), limit: 200, cursor }
		});
		for (const item of res.items ?? []) out.push(mapItem(item, { forceCompleted: true }));
		cursor = res.next_cursor ?? undefined;
		if (!cursor) break;
	}
	return out;
}
