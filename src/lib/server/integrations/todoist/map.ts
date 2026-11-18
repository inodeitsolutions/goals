import type { ContainerInput, TaskInput } from '../sdk';

/** Loose shapes of the Todoist objects we read (only fields we use). */
export interface TdItem {
	id: string;
	content: string;
	description?: string | null;
	project_id?: string | null;
	section_id?: string | null;
	labels?: string[] | null;
	priority?: number | null;
	due?: { date?: string | null; is_recurring?: boolean | null } | null;
	duration?: { amount?: number | null; unit?: string | null } | null;
	checked?: boolean | number | null;
	completed_at?: string | null;
	is_deleted?: boolean | number | null;
	url?: string | null;
}
export interface TdProject {
	id: string;
	name: string;
	parent_id?: string | null;
	is_deleted?: boolean | number | null;
	is_archived?: boolean | number | null;
}
export interface TdSection {
	id: string;
	name: string;
	project_id: string;
	is_deleted?: boolean | number | null;
	is_archived?: boolean | number | null;
}
export interface TdLabel {
	id: string;
	name: string;
	is_deleted?: boolean | number | null;
}

/** Container ids carry their kind so a project and a section can never collide. */
export const projectKey = (id: string) => `project:${id}`;
export const sectionKey = (id: string) => `section:${id}`;

export const isDeleted = (o: { is_deleted?: boolean | number | null }) => Boolean(o.is_deleted);

export function mapItem(item: TdItem, opts: { forceCompleted?: boolean } = {}): TaskInput {
	const completed = Boolean(opts.forceCompleted || item.checked || item.completed_at);
	const p = Number(item.priority);
	return {
		externalId: String(item.id),
		title: item.content,
		description: item.description ?? undefined,
		status: completed ? 'completed' : 'open',
		// due.date is YYYY-MM-DD, or a datetime for timed tasks; the day part is what we track.
		dueDate: item.due?.date ? item.due.date.slice(0, 10) : null,
		priority: (p >= 1 && p <= 4 ? p : 1) as TaskInput['priority'],
		completedAt: completed ? (item.completed_at ? new Date(item.completed_at) : new Date()) : null,
		containerIds: [
			...(item.project_id ? [projectKey(item.project_id)] : []),
			...(item.section_id ? [sectionKey(item.section_id)] : [])
		],
		tags: item.labels ?? [],
		// A duration in days spans several days rather than estimating effort, so it is skipped.
		durationMin:
			item.duration?.unit === 'minute' && Number(item.duration.amount) > 0
				? Number(item.duration.amount)
				: null,
		url: item.url ?? `https://app.todoist.com/app/task/${item.id}`
	};
}

export function mapContainers(src: {
	projects?: TdProject[];
	sections?: TdSection[];
	labels?: TdLabel[];
}): { containers: ContainerInput[]; deleted: { kind: string; externalId: string }[] } {
	const containers: ContainerInput[] = [];
	const deleted: { kind: string; externalId: string }[] = [];
	const put = (
		o: { is_deleted?: boolean | number | null; is_archived?: boolean | number | null },
		kind: string,
		externalId: string,
		c: ContainerInput
	) => (isDeleted(o) || o.is_archived ? deleted.push({ kind, externalId }) : containers.push(c));

	for (const p of src.projects ?? [])
		put(p, 'project', p.id, {
			externalId: p.id,
			kind: 'project',
			name: p.name,
			parentExternalId: p.parent_id ?? undefined
		});
	for (const s of src.sections ?? [])
		put(s, 'section', s.id, {
			externalId: s.id,
			kind: 'section',
			name: s.name,
			parentExternalId: s.project_id
		});
	// Labels are referenced by name on tasks, so the name is the stable key.
	for (const l of src.labels ?? [])
		put(l, 'label', l.name, { externalId: l.name, kind: 'label', name: l.name });
	return { containers, deleted };
}
