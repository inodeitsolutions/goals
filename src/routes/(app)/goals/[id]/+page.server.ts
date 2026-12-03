import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import {
	addNote,
	addPhase,
	deleteGoal,
	deletePhase,
	getGoal,
	listNotes,
	setGoalStatus,
	setPhaseCompleted,
	updatePhase
} from '../../../../lib/server/repos/goals';
import { getModule } from '../../../../lib/server/integrations/registry';
import { getIntegration, listIntegrations } from '../../../../lib/server/repos/integrations';
import { linkMetricToGoal, listMetrics, unlinkMetric } from '../../../../lib/server/repos/metrics';
import {
	addRule,
	deleteRule,
	listContainers,
	listOpenTasks,
	listRules
} from '../../../../lib/server/repos/tasks';
import { buildBoardTasks } from '../../../../lib/server/services/board';
import { rebuildLinks } from '../../../../lib/server/services/links';
import { parseEstimate, parseHabitCheck, parseReschedule } from '../../../../lib/server/task-form';
import { setCheckin } from '../../../../lib/server/repos/habits';
import {
	completeTask,
	createTaskFromRule,
	estimateTask,
	rescheduleTask
} from '../../../../lib/server/services/task-actions';
import { dateIn } from '../../../../lib/core/calendar';
import { NotFoundError } from '../../../../lib/server/repos/scope';
import { summarizeGoal } from '../../../../lib/server/services/goal-summary';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const ctx = { userId: locals.user!.id };
	const goal = await getGoal(ctx, params.id);
	if (!goal) error(404);
	const opts = { timezone: locals.user!.timezone, weekStart: locals.user!.weekStart };
	const [summary, notes, allMetrics, rules, containers, openTasks, accounts, boardTasks] =
		await Promise.all([
			summarizeGoal(ctx, goal, opts),
			listNotes(ctx, goal.id),
			listMetrics(ctx),
			listRules(ctx, goal.id),
			listContainers(ctx),
			listOpenTasks(ctx),
			listIntegrations(ctx),
			buildBoardTasks(ctx, { timezone: locals.user!.timezone, goalId: goal.id })
		]);
	const linked = new Set(summary.metrics.map((x) => x.metric.id));

	// Only accounts whose provider can bind goals to tasks are offered in the rule form.
	const ruleAccounts = accounts.flatMap((a) => {
		const mod = getModule(a.providerId);
		if (!mod || mod.manifest.ruleTypes.length === 0) return [];
		return [
			{
				id: a.id,
				label: a.label,
				ruleTypes: mod.manifest.ruleTypes.map((r) => ({ id: r.id, input: r.input })),
				containers: containers
					.filter((c) => c.integrationId === a.id)
					.map((c) => ({ kind: c.kind, externalId: c.externalId, name: c.name })),
				tasks: openTasks
					.filter((t) => t.integrationId === a.id)
					.map((t) => ({ id: t.id, title: t.title }))
			}
		];
	});

	// Human-readable description of each saved rule (container/task names instead of ids).
	const ruleViews = rules.map((r) => {
		const acc = ruleAccounts.find((a) => a.id === r.integrationId);
		const input = acc?.ruleTypes.find((t) => t.id === r.ruleType)?.input;
		const value = input ? String(r.params[input.param] ?? '') : '';
		const name =
			input?.kind === 'container'
				? (acc?.containers.find((c) => c.kind === input.containerKind && c.externalId === value)
						?.name ?? value)
				: (acc?.tasks.find((t) => t.id === value)?.title ?? value);
		return { id: r.id, ruleType: r.ruleType, phaseId: r.phaseId, account: acc?.label ?? '', name };
	});

	// Rules a new task can be created from: the provider must support create and the rule must be
	// able to shape a task (applyToNewTask). Phase rules double as "create in this phase".
	const createRules = rules.flatMap((r) => {
		const providerId = accounts.find((a) => a.id === r.integrationId)?.providerId;
		const mod = providerId ? getModule(providerId) : undefined;
		const def = mod?.manifest.ruleTypes.find((t) => t.id === r.ruleType);
		if (!mod?.manifest.taskFeatures?.create || !def?.applyToNewTask) return [];
		const view = ruleViews.find((v) => v.id === r.id)!;
		const phase = r.phaseId ? summary.phases.find((p) => p.id === r.phaseId)?.title : null;
		return [{ id: r.id, label: [view.account, view.name, phase].filter(Boolean).join(' · ') }];
	});
	const completableIntegrations = accounts
		.filter((a) => getModule(a.providerId)?.manifest.taskFeatures?.complete)
		.map((a) => a.id);
	const reschedulableIntegrations = accounts
		.filter((a) => getModule(a.providerId)?.manifest.taskFeatures?.reschedule)
		.map((a) => a.id);
	const estimableIntegrations = accounts
		.filter((a) => getModule(a.providerId)?.manifest.taskFeatures?.estimate)
		.map((a) => a.id);

	return {
		summary,
		notes,
		createRules,
		completableIntegrations,
		reschedulableIntegrations,
		estimableIntegrations,
		capacity: {
			weekdayMin: locals.user!.capacityWeekdayMin,
			weekendMin: locals.user!.capacityWeekendMin
		},
		boardTasks,
		today: dateIn(locals.user!.timezone),
		weekStart: (locals.user!.weekStart === 0 ? 0 : 1) as 0 | 1,
		ruleAccounts,
		rules: ruleViews,
		linkable: allMetrics
			.filter((x) => !linked.has(x.id) && !x.hidden)
			.map((x) => ({
				id: x.id,
				name: x.name,
				catalogKey: x.catalogKey,
				unit: x.unit
			}))
	};
};

const num = z.coerce.number().finite();
const day = z.preprocess((v) => (v === '' || v == null ? null : v), z.iso.date().nullable());

export const actions: Actions = {
	taskEstimate: async ({ request, locals }) => {
		const parsed = parseEstimate(await request.formData());
		if (!parsed) return fail(400, { taskError: 'failed' as const });
		const r = await estimateTask({ userId: locals.user!.id }, parsed.id, parsed.minutes);
		if (!r.ok) return fail(400, { taskError: r.error });
	},
	habit: async ({ request, locals }) => {
		const parsed = parseHabitCheck(await request.formData(), dateIn(locals.user!.timezone));
		const ok =
			parsed &&
			(await setCheckin({ userId: locals.user!.id }, parsed.goalId, parsed.day, parsed.done));
		if (!ok) return fail(400, { habitInvalid: true });
	},
	taskReschedule: async ({ request, locals }) => {
		const parsed = parseReschedule(await request.formData());
		if (!parsed) return fail(400, { taskError: 'failed' as const });
		const r = await rescheduleTask({ userId: locals.user!.id }, parsed.id, parsed.dueDate);
		if (!r.ok) return fail(400, { taskError: r.error });
	},
	status: async ({ request, locals, params }) => {
		const s = z
			.enum(['active', 'completed', 'abandoned'])
			.parse((await request.formData()).get('status'));
		await setGoalStatus({ userId: locals.user!.id }, params.id, s);
		if (s !== 'active') redirect(303, '/archive');
	},
	delete: async ({ locals, params }) => {
		await deleteGoal({ userId: locals.user!.id }, params.id);
		redirect(303, '/');
	},
	note: async ({ request, locals, params }) => {
		const body = String((await request.formData()).get('body') ?? '').trim();
		if (!body) return fail(400, { noteInvalid: true });
		await addNote({ userId: locals.user!.id }, params.id, body);
	},
	phase: async ({ request, locals, params }) => {
		const parsed = z
			.object({ title: z.string().trim().min(1).max(255), startDate: day, dueDate: z.iso.date() })
			.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { phaseInvalid: true });
		await addPhase({ userId: locals.user!.id }, params.id, parsed.data);
	},
	phaseUpdate: async ({ request, locals }) => {
		const parsed = z
			.object({
				id: z.string().min(1),
				title: z.string().trim().min(1).max(255),
				startDate: day,
				dueDate: z.iso.date()
			})
			.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { phaseInvalid: true });
		const { id, ...patch } = parsed.data;
		await updatePhase({ userId: locals.user!.id }, id, patch);
	},
	phaseToggle: async ({ request, locals }) => {
		const f = await request.formData();
		await setPhaseCompleted(
			{ userId: locals.user!.id },
			String(f.get('id')),
			f.get('done') === '1'
		);
	},
	phaseDelete: async ({ request, locals }) => {
		await deletePhase({ userId: locals.user!.id }, String((await request.formData()).get('id')));
	},
	link: async ({ request, locals, params }) => {
		const parsed = z
			.object({
				metricId: z.string().length(26),
				startValue: num,
				targetValue: num,
				direction: z.enum(['up', 'down']),
				targetDate: day
			})
			.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { linkInvalid: true });
		try {
			await linkMetricToGoal({ userId: locals.user!.id }, { goalId: params.id, ...parsed.data });
		} catch (e) {
			if (e instanceof NotFoundError) return fail(404, { linkInvalid: true });
			throw e;
		}
	},
	ruleAdd: async ({ request, locals, params }) => {
		const ctx = { userId: locals.user!.id };
		const f = Object.fromEntries(await request.formData());
		const integration = await getIntegration(ctx, String(f.integrationId));
		const def =
			integration &&
			getModule(integration.providerId)?.manifest.ruleTypes.find((r) => r.id === f.ruleType);
		if (!integration || !def || !f.value) return fail(400, { ruleInvalid: true });
		const parsed = def.paramsSchema.safeParse({ [def.input.param]: String(f.value) });
		if (!parsed.success) return fail(400, { ruleInvalid: true });
		try {
			await addRule(ctx, {
				goalId: params.id,
				phaseId: f.phaseId ? String(f.phaseId) : null,
				integrationId: integration.id,
				ruleType: def.id,
				params: parsed.data
			});
		} catch (e) {
			if (e instanceof NotFoundError) return fail(404, { ruleInvalid: true });
			throw e;
		}
		await rebuildLinks(ctx, integration.id);
	},
	taskCreate: async ({ request, locals }) => {
		const parsed = z
			.object({
				ruleId: z.string().min(1),
				title: z.string().trim().min(1).max(500),
				dueDate: day,
				priority: z.coerce.number().int().min(1).max(4).default(1)
			})
			.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { taskError: 'failed' as const });
		const r = await createTaskFromRule(
			{ userId: locals.user!.id },
			{
				ruleId: parsed.data.ruleId,
				title: parsed.data.title,
				dueDate: parsed.data.dueDate,
				priority: parsed.data.priority as 1 | 2 | 3 | 4
			}
		);
		return r.ok ? { taskCreated: true } : fail(400, { taskError: r.error });
	},
	taskComplete: async ({ request, locals }) => {
		const r = await completeTask(
			{ userId: locals.user!.id },
			String((await request.formData()).get('id') ?? '')
		);
		if (!r.ok) return fail(400, { taskError: r.error });
	},
	ruleDelete: async ({ request, locals }) => {
		const ctx = { userId: locals.user!.id };
		const integrationId = await deleteRule(ctx, String((await request.formData()).get('id')));
		if (integrationId) await rebuildLinks(ctx, integrationId);
	},
	unlink: async ({ request, locals }) => {
		await unlinkMetric({ userId: locals.user!.id }, String((await request.formData()).get('id')));
	}
};
