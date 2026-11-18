import {
	ProviderAuthError,
	ProviderRateLimitError,
	ProviderRecurringError,
	type TaskDraft
} from '../integrations/sdk';
import { getGoal } from '../repos/goals';
import type { UserContext } from '../repos/scope';
import {
	getRule,
	getTaskWithRef,
	markTaskCompleted,
	setTaskDueDate,
	setTaskDuration,
	upsertTasks
} from '../repos/tasks';
import { rebuildLinks } from './links';
import { openProvider } from './provider';

export type ActionError =
	'not_found' | 'unsupported' | 'auth' | 'rate_limited' | 'recurring' | 'failed';
export type ActionResult = { ok: true } | { ok: false; error: ActionError };

const fail = (error: ActionError): ActionResult => ({ ok: false, error });

function classify(e: unknown): ActionError {
	if (e instanceof ProviderAuthError) return 'auth';
	if (e instanceof ProviderRateLimitError) return 'rate_limited';
	if (e instanceof ProviderRecurringError) return 'recurring';
	return 'failed'; // details are deliberately dropped: provider errors can carry task data
}

export interface NewTaskInput {
	ruleId: string;
	title: string;
	description?: string;
	dueDate?: string | null;
	priority?: 1 | 2 | 3 | 4;
}

/**
 * Creates a task at the provider, shaped by one of the goal's link rules so it lands where that
 * rule looks (project/label/...), then mirrors it locally and relinks. Source of truth stays the
 * provider; the next sync returns the same task and is a no-op thanks to external_refs.
 */
export async function createTaskFromRule(
	ctx: UserContext,
	input: NewTaskInput
): Promise<ActionResult> {
	const rule = await getRule(ctx, input.ruleId);
	if (!rule || !(await getGoal(ctx, rule.goalId))) return fail('not_found');
	const opened = await openProvider(ctx, rule.integrationId);
	if (!opened) return fail('not_found');

	const def = opened.mod.manifest.ruleTypes.find((r) => r.id === rule.ruleType);
	const params = def?.paramsSchema.safeParse(rule.params);
	const create = opened.provider.tasks?.createTask;
	if (
		!def?.applyToNewTask ||
		!params?.success ||
		!create ||
		!opened.mod.manifest.taskFeatures?.create
	)
		return fail('unsupported');

	const draft: TaskDraft = def.applyToNewTask(params.data, {
		title: input.title,
		description: input.description,
		dueDate: input.dueDate ?? null,
		priority: input.priority,
		containerIds: [],
		tags: []
	});
	try {
		const created = await create.call(opened.provider.tasks, draft);
		await upsertTasks(ctx, opened.integration.id, [created]);
		await rebuildLinks(ctx, opened.integration.id);
		return { ok: true };
	} catch (e) {
		return fail(classify(e));
	}
}

/** Completes a task at the provider and mirrors it locally. Idempotent. */
export async function completeTask(ctx: UserContext, taskId: string): Promise<ActionResult> {
	const found = await getTaskWithRef(ctx, taskId);
	if (!found) return fail('not_found');
	if (found.task.status === 'completed') return { ok: true };

	const opened = await openProvider(ctx, found.task.integrationId);
	const complete = opened?.provider.tasks?.completeTask;
	if (!opened || !complete || !opened.mod.manifest.taskFeatures?.complete)
		return fail('unsupported');
	try {
		await complete.call(opened.provider.tasks, found.externalId);
		await markTaskCompleted(ctx, taskId);
		return { ok: true };
	} catch (e) {
		return fail(classify(e));
	}
}

/**
 * Moves an open task to another day (null = no date) at the provider, then mirrors the date
 * locally so the board updates before the next sync. Recurring tasks are refused.
 */
export async function rescheduleTask(
	ctx: UserContext,
	taskId: string,
	dueDate: string | null
): Promise<ActionResult> {
	const found = await getTaskWithRef(ctx, taskId);
	if (!found || found.task.status !== 'open') return fail('not_found');
	if (found.task.dueDate === dueDate) return { ok: true };

	const opened = await openProvider(ctx, found.task.integrationId);
	const reschedule = opened?.provider.tasks?.rescheduleTask;
	if (!opened || !reschedule || !opened.mod.manifest.taskFeatures?.reschedule)
		return fail('unsupported');
	try {
		await reschedule.call(opened.provider.tasks, found.externalId, dueDate);
		await setTaskDueDate(ctx, taskId, dueDate);
		return { ok: true };
	} catch (e) {
		return fail(classify(e));
	}
}

/** Sets (or clears, with null) an open task's effort estimate at the provider and mirrors it. */
export async function estimateTask(
	ctx: UserContext,
	taskId: string,
	minutes: number | null
): Promise<ActionResult> {
	const found = await getTaskWithRef(ctx, taskId);
	if (!found || found.task.status !== 'open') return fail('not_found');
	if ((found.task.durationMin ?? null) === minutes) return { ok: true };

	const opened = await openProvider(ctx, found.task.integrationId);
	const estimate = opened?.provider.tasks?.setTaskDuration;
	if (!opened || !estimate || !opened.mod.manifest.taskFeatures?.estimate)
		return fail('unsupported');
	try {
		await estimate.call(opened.provider.tasks, found.externalId, minutes);
		await setTaskDuration(ctx, taskId, minutes);
		return { ok: true };
	} catch (e) {
		return fail(classify(e));
	}
}
