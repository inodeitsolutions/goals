<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { goalTypeLabel } from '../../../../lib/goal-type';
	import { taskErrorText } from '../../../../lib/task-errors';
	import Icon from '../../../../lib/components/Icon.svelte';
	import PhaseTimeline from '../../../../lib/components/PhaseTimeline.svelte';
	import TaskBoard from '../../../../lib/components/TaskBoard.svelte';
	import RescheduleMenu from '../../../../lib/components/RescheduleMenu.svelte';
	import EstimateMenu from '../../../../lib/components/EstimateMenu.svelte';
	import MetricChart from '../../../../lib/components/MetricChart.svelte';
	import HabitLog from '../../../../lib/components/HabitLog.svelte';
	import { fmtDate, fmtDateTime, fmtDuration, fmtNumber } from '../../../../lib/format';
	import { metricName } from '../../../../lib/metric-labels';
	import * as messages from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const s = $derived(data.summary);
	const g = $derived(s.goal);

	const typeLabel = $derived(goalTypeLabel(g.type));
	const statusBadge = $derived(
		{ on_track: 'badge-ok', behind: 'badge-bad', inactive: 'badge-warn', no_data: 'badge-idle' }[
			s.status
		]
	);
	const statusLabel = $derived(
		s.status === 'on_track'
			? m.status_on_track()
			: s.status === 'behind'
				? m.status_behind()
				: s.status === 'inactive'
					? m.status_inactive({ days: s.idleDays ?? 0 })
					: m.status_no_data()
	);
	// Destructive forms ask first; `enhance` then proceeds as usual.
	const confirmDelete: SubmitFunction = ({ cancel }) => {
		if (!confirm(m.confirm_delete())) cancel();
	};

	const phaseLabel = $derived({
		done: m.phase_status_done(),
		late: m.phase_status_late(),
		at_risk: m.phase_status_at_risk(),
		on_track: m.phase_status_on_track(),
		upcoming: m.phase_status_upcoming()
	});
	const phaseBadge = {
		done: 'badge-ok',
		late: 'badge-bad',
		at_risk: 'badge-warn',
		on_track: 'badge-ok',
		upcoming: 'badge-idle'
	} as const;

	const kindLookup = messages as unknown as Record<string, (() => string) | undefined>;
	const ruleKind = (id: string) => kindLookup[`rule_kind_${id}`]?.() ?? id;

	// Rule form state: pick account -> rule type -> value (container or task).
	let taskView = $state<'list' | 'board'>('list');
	// Start on the first account/type: an empty value would leave both selects blank and the
	// form would post without them.
	// svelte-ignore state_referenced_locally
	let ruleAccountId = $state(data.ruleAccounts[0]?.id ?? '');
	// svelte-ignore state_referenced_locally
	let ruleTypeId = $state(data.ruleAccounts[0]?.ruleTypes[0]?.id ?? '');
	const account = $derived(
		data.ruleAccounts.find((a) => a.id === ruleAccountId) ?? data.ruleAccounts[0]
	);
	const ruleType = $derived(
		account?.ruleTypes.find((r) => r.id === ruleTypeId) ?? account?.ruleTypes[0]
	);
	const valueOptions = $derived.by(() => {
		const input = ruleType?.input;
		if (!account || !input) return [];
		return input.kind === 'container'
			? account.containers
					.filter((c) => c.kind === input.containerKind)
					.map((c) => ({ value: c.externalId, label: c.name }))
			: account.tasks.map((t) => ({ value: t.id, label: t.title }));
	});
	const phaseName = (id: string | null) => s.phases.find((p) => p.id === id)?.title;
	const canComplete = (integrationId: string) =>
		data.completableIntegrations.includes(integrationId);
	const canReschedule = (integrationId: string) =>
		data.reschedulableIntegrations.includes(integrationId);
	const canEstimate = (integrationId: string) => data.estimableIntegrations.includes(integrationId);
	const prioLabel = (p: number) => `P${5 - p}`; // Todoist shows 4 (highest) as p1

	// Metrics sharing a group (blood pressure) are drawn on one chart.
	const chartGroups = $derived.by(() => {
		const byGroup = new Map<string, typeof s.metrics>();
		for (const mt of s.metrics) {
			const key = mt.metric.groupId ?? mt.metric.id;
			byGroup.set(key, [...(byGroup.get(key) ?? []), mt]);
		}
		return [...byGroup.values()];
	});
</script>

<a class="link-quiet mb-2 inline-flex items-center gap-0.5" href="/">
	<Icon name="left" class="size-4" />{m.back()}
</a>
<div class="mb-6 flex flex-wrap items-start justify-between gap-3">
	<div class="min-w-0 flex-1">
		<div class="mb-1 flex flex-wrap items-center gap-2">
			<span
				class="text-xs font-medium tracking-wide text-neutral-500 uppercase dark:text-neutral-400"
				>{typeLabel}{g.area ? ` · ${g.area}` : ''}</span
			>
			{#if g.status === 'active'}<span class="badge {statusBadge}">{statusLabel}</span>{/if}
		</div>
		<h1 class="page-title">{g.title}</h1>
		{#if g.description}<p class="mt-1">{g.description}</p>{/if}
		{#if g.why}<p class="muted mt-1 italic">{g.why}</p>{/if}
		{#if s.progress !== null}
			<div class="mt-3 flex max-w-md items-center gap-2">
				<div class="progress flex-1">
					<div class="progress-bar" style="width:{Math.round(s.progress * 100)}%"></div>
				</div>
				<span class="text-sm font-medium tabular-nums">{Math.round(s.progress * 100)}%</span>
			</div>
		{/if}
	</div>
	<form method="POST" action="?/status" use:enhance class="flex flex-wrap gap-2">
		<a class="btn-ghost" href={`/goals/${g.id}/edit`}>{m.edit()}</a>
		{#if g.status === 'active'}
			<button class="btn-ghost" name="status" value="completed">{m.goal_complete()}</button>
			<button class="btn-ghost" name="status" value="abandoned">{m.goal_abandon()}</button>
		{:else}
			<button class="btn-ghost" name="status" value="active">{m.goal_reactivate()}</button>
		{/if}
	</form>
</div>

{#if g.type === 'metric'}
	<section class="mb-6 flex flex-col gap-4">
		<h2 class="section-title">{m.metrics_section()}</h2>
		{#if s.metrics.length === 0}<p class="muted">{m.no_metrics_linked()}</p>{/if}

		{#each chartGroups as group (group[0].goalMetricId)}
			<div class="card">
				{#each group as mt (mt.goalMetricId)}
					<div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
						<div class="font-medium">{metricName(mt.metric)}</div>
						<div class="flex items-center gap-3 text-sm tabular-nums">
							<span>
								{mt.current === null ? '–' : fmtNumber(mt.current, mt.metric.decimals)} → {fmtNumber(
									mt.target,
									mt.metric.decimals
								)}
								{mt.metric.unit}
							</span>
							<span class="muted">{Math.round(mt.progress * 100)}%</span>
							<form method="POST" action="?/unlink" use:enhance={confirmDelete}>
								<input type="hidden" name="id" value={mt.goalMetricId} />
								<button class="link-quiet">{m.unlink()}</button>
							</form>
						</div>
					</div>
					{#if mt.reached}
						<p class="muted">{m.eta_reached()}</p>
					{:else if mt.etaIso}
						<p class="muted">{m.eta_text({ date: fmtDate(mt.etaIso) })}</p>
					{:else if mt.trendAway}
						<p class="muted">{m.trend_away()}</p>
					{:else if !mt.hasTrend}
						<p class="muted">{m.trend_need_data()}</p>
					{/if}
				{/each}

				{#if group.some((x) => x.points.length)}
					<div class="mt-3">
						<MetricChart
							series={group.map((x) => ({ name: metricName(x.metric), points: x.points }))}
							target={group.length === 1 ? group[0].target : null}
							direction={group[0].direction}
						/>
					</div>
				{/if}
				<a class="link-quiet mt-2 inline-block underline" href={`/metrics/${group[0].metric.id}`}
					>{m.entries_title()}</a
				>
			</div>
		{/each}

		{#if form && 'linkInvalid' in form}<p class="error-text">{m.form_invalid()}</p>{/if}
		{#if data.linkable.length}
			<form method="POST" action="?/link" use:enhance class="card grid gap-3 sm:grid-cols-6">
				<div class="sm:col-span-2">
					<label class="label" for="metricId">{m.link_metric()}</label>
					<select class="input" id="metricId" name="metricId" required>
						{#each data.linkable as l (l.id)}
							<option value={l.id}>{metricName(l)} ({l.unit})</option>
						{/each}
					</select>
				</div>
				<div>
					<label class="label" for="startValue">{m.start_value()}</label>
					<input class="input" id="startValue" name="startValue" inputmode="decimal" required />
				</div>
				<div>
					<label class="label" for="targetValue">{m.target_value()}</label>
					<input class="input" id="targetValue" name="targetValue" inputmode="decimal" required />
				</div>
				<div>
					<label class="label" for="direction">{m.direction()}</label>
					<select class="input" id="direction" name="direction">
						<option value="down">{m.direction_down()}</option>
						<option value="up">{m.direction_up()}</option>
					</select>
				</div>
				<div>
					<label class="label" for="ltd">{m.goal_target_date()}</label>
					<input class="input" id="ltd" name="targetDate" type="date" value={g.targetDate ?? ''} />
				</div>
				<div class="sm:col-span-6"><button class="btn">{m.add()}</button></div>
			</form>
		{/if}
	</section>
{/if}

{#if s.habit}
	<section class="mb-6 flex flex-col gap-3">
		{#if form && 'habitInvalid' in form}<p class="error-text">{m.form_invalid()}</p>{/if}
		<HabitLog habit={s.habit} goalId={g.id} action="?/habit" />
	</section>
{/if}

{#if g.type === 'project'}
	<section class="mb-6 flex flex-col gap-3">
		<h2 class="section-title">{m.phases_section()}</h2>
		<PhaseTimeline
			phases={s.phases}
			goalStart={g.startDate}
			goalDeadline={g.targetDate}
			today={data.today}
		/>
		{#each s.phases as p (p.id)}
			<div class="card flex flex-wrap items-center justify-between gap-2">
				<div>
					<div class="font-medium {p.done ? 'line-through opacity-60' : ''}">{p.title}</div>
					<div class="muted">
						{m.next_deadline({ date: fmtDate(p.dueDate) })}
						{#if p.taskTotal}· {m.tasks_progress({ done: p.taskDone, total: p.taskTotal })}{/if}
					</div>
				</div>
				<div class="flex items-center gap-2">
					<span class="badge {phaseBadge[p.status]}">{phaseLabel[p.status]}</span>
					<form method="POST" action="?/phaseToggle" use:enhance>
						<input type="hidden" name="id" value={p.id} />
						<input type="hidden" name="done" value={p.done ? '0' : '1'} />
						<button class="btn-ghost">{p.done ? m.mark_undone() : m.mark_done()}</button>
					</form>
					<form method="POST" action="?/phaseDelete" use:enhance={confirmDelete}>
						<input type="hidden" name="id" value={p.id} />
						<button class="link-quiet">{m.delete()}</button>
					</form>
				</div>
				<details class="w-full">
					<summary class="link-quiet cursor-pointer">{m.edit()}</summary>
					<form
						method="POST"
						action="?/phaseUpdate"
						use:enhance
						class="mt-2 grid gap-3 sm:grid-cols-4"
					>
						<input type="hidden" name="id" value={p.id} />
						<div class="sm:col-span-2">
							<label class="label" for="pt-{p.id}">{m.phase_title()}</label>
							<input class="input" id="pt-{p.id}" name="title" required value={p.title} />
						</div>
						<div>
							<label class="label" for="ps-{p.id}">{m.phase_start()}</label>
							<input
								class="input"
								id="ps-{p.id}"
								name="startDate"
								type="date"
								value={p.startDate ?? ''}
							/>
						</div>
						<div>
							<label class="label" for="pd-{p.id}">{m.phase_due()}</label>
							<input
								class="input"
								id="pd-{p.id}"
								name="dueDate"
								type="date"
								required
								value={p.dueDate}
							/>
						</div>
						<div class="sm:col-span-4"><button class="btn">{m.save()}</button></div>
					</form>
				</details>
			</div>
		{/each}
		{#if form && 'phaseInvalid' in form}<p class="error-text">{m.form_invalid()}</p>{/if}
		<form method="POST" action="?/phase" use:enhance class="card grid gap-3 sm:grid-cols-4">
			<div class="sm:col-span-2">
				<label class="label" for="ptitle">{m.phase_title()}</label>
				<input class="input" id="ptitle" name="title" required />
			</div>
			<div>
				<label class="label" for="pstart">{m.phase_start()}</label>
				<input class="input" id="pstart" name="startDate" type="date" />
			</div>
			<div>
				<label class="label" for="pdue">{m.phase_due()}</label>
				<input class="input" id="pdue" name="dueDate" type="date" required />
			</div>
			<div class="sm:col-span-4"><button class="btn">{m.add()}</button></div>
		</form>
	</section>
{/if}

<section class="mb-6 flex flex-col gap-3">
	<div class="flex items-center justify-between gap-2">
		<h2 class="section-title">{m.tasks_section()}</h2>
		<div class="seg">
			<button
				type="button"
				class="seg-item {taskView === 'list' ? 'seg-on' : ''}"
				aria-pressed={taskView === 'list'}
				onclick={() => (taskView = 'list')}>{m.goal_view_list()}</button
			>
			<button
				type="button"
				class="seg-item {taskView === 'board' ? 'seg-on' : ''}"
				aria-pressed={taskView === 'board'}
				onclick={() => (taskView = 'board')}>{m.goal_view_board()}</button
			>
		</div>
	</div>

	{#if form && 'taskError' in form}
		<p class="error-text">{taskErrorText(form.taskError)}</p>
	{/if}

	{#if data.createRules.length}
		<details class="card">
			<summary class="cursor-pointer font-medium">{m.task_create()}</summary>
			<form method="POST" action="?/taskCreate" use:enhance class="mt-3 grid gap-3 sm:grid-cols-4">
				<div class="sm:col-span-4">
					<label class="label" for="tTitle">{m.task_title()}</label>
					<input class="input" id="tTitle" name="title" required maxlength="500" />
				</div>
				<div>
					<label class="label" for="tDue">{m.task_due_date()}</label>
					<input class="input" id="tDue" name="dueDate" type="date" />
				</div>
				<div>
					<label class="label" for="tPrio">{m.task_priority()}</label>
					<select class="input" id="tPrio" name="priority">
						<option value="1">P4</option>
						<option value="2">P3</option>
						<option value="3">P2</option>
						<option value="4">P1</option>
					</select>
				</div>
				<div class="sm:col-span-2">
					<label class="label" for="tRule">{m.task_where()}</label>
					<select class="input" id="tRule" name="ruleId">
						{#each data.createRules as r (r.id)}<option value={r.id}>{r.label}</option>{/each}
					</select>
				</div>
				<div class="flex items-center gap-3 sm:col-span-4">
					<button class="btn">{m.task_create_submit()}</button>
					{#if form && 'taskCreated' in form}<span class="muted">{m.task_created()}</span>{/if}
				</div>
			</form>
		</details>
	{/if}

	{#if taskView === 'board'}
		<TaskBoard
			tasks={data.boardTasks}
			today={data.today}
			weekStart={data.weekStart}
			completeAction="?/taskComplete"
			rescheduleAction="?/taskReschedule"
			estimateAction="?/taskEstimate"
			capacity={data.capacity}
		/>
	{:else}
		{#if s.openTasks.length + s.completedTasks.length === 0}
			<p class="muted">{m.tasks_none()}</p>
		{/if}
		{#if s.openTasks.length}
			<h3 class="muted mt-1">{m.tasks_open()} ({s.openTasks.length})</h3>
			<ul class="card divide-y divide-neutral-100 py-1 dark:divide-neutral-800">
				{#each s.openTasks as t (t.id)}
					<li class="flex items-center justify-between gap-2 py-2.5">
						<div class="flex min-w-0 items-center gap-2.5">
							{#if canComplete(t.integrationId)}
								<form method="POST" action="?/taskComplete" use:enhance>
									<input type="hidden" name="id" value={t.id} />
									<button class="check" title={m.task_complete()} aria-label={m.task_complete()}
										><Icon name="check" class="size-3.5" /></button
									>
								</form>
							{/if}
							<span class="min-w-0 break-words">
								{#if t.url}<a
										class="hover:underline"
										href={t.url}
										target="_blank"
										rel="noopener noreferrer">{t.title}</a
									>{:else}{t.title}{/if}
								{#if t.phaseId}<span class="muted ml-2">{phaseName(t.phaseId)}</span>{/if}
							</span>
						</div>
						<div class="muted flex shrink-0 items-center gap-1 text-right">
							{[t.dueDate && m.task_due({ date: fmtDate(t.dueDate) }), prioLabel(t.priority)]
								.filter(Boolean)
								.join(' · ')}
							{#if canEstimate(t.integrationId)}
								<EstimateMenu taskId={t.id} action="?/taskEstimate" current={t.durationMin} />
							{:else if t.durationMin}
								· {fmtDuration(t.durationMin)}
							{/if}
							{#if canReschedule(t.integrationId)}
								<RescheduleMenu
									taskId={t.id}
									action="?/taskReschedule"
									today={data.today}
									weekStart={data.weekStart}
									current={t.dueDate}
								/>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
		{#if s.completedTasks.length}
			<details>
				<summary class="muted cursor-pointer">{m.tasks_done()} ({s.completedTasks.length})</summary>
				<ul class="mt-1 divide-y divide-neutral-200 dark:divide-neutral-800">
					{#each s.completedTasks.slice(0, 50) as t (t.id)}
						<li class="flex items-center justify-between gap-2 py-1.5 opacity-70">
							<span class="line-through">{t.title}</span>
							{#if t.completedAt}<span class="muted">{fmtDate(t.completedAt)}</span>{/if}
						</li>
					{/each}
				</ul>
			</details>
		{/if}
	{/if}

	<h3 class="mt-2 font-medium">{m.rules_section()}</h3>
	{#if data.rules.length === 0}<p class="muted">{m.rules_none()}</p>{/if}
	<ul class="flex flex-col gap-2">
		{#each data.rules as r (r.id)}
			<li class="card flex items-center justify-between gap-2 py-2">
				<div class="text-sm">
					<span class="muted">{r.account} · {ruleKind(r.ruleType)}:</span>
					<span class="font-medium">{r.name}</span>
					{#if r.phaseId}<span class="muted">
							· {m.rule_scope_phase({ phase: phaseName(r.phaseId) ?? '' })}</span
						>{/if}
				</div>
				<form method="POST" action="?/ruleDelete" use:enhance={confirmDelete}>
					<input type="hidden" name="id" value={r.id} />
					<button class="link-quiet">{m.rule_remove()}</button>
				</form>
			</li>
		{/each}
	</ul>

	{#if data.ruleAccounts.length === 0}
		<p class="muted">
			{m.rule_needs_integration()}
			<a class="underline" href="/integrations">{m.nav_integrations()}</a>
		</p>
	{:else}
		{#if form && 'ruleInvalid' in form}<p class="error-text">{m.form_invalid()}</p>{/if}
		<form method="POST" action="?/ruleAdd" use:enhance class="card grid gap-3 sm:grid-cols-4">
			<div>
				<label class="label" for="rIntegration">{m.rule_integration()}</label>
				<select
					class="input"
					id="rIntegration"
					name="integrationId"
					bind:value={ruleAccountId}
					onchange={() => (ruleTypeId = account?.ruleTypes[0]?.id ?? '')}
				>
					{#each data.ruleAccounts as a (a.id)}<option value={a.id}>{a.label}</option>{/each}
				</select>
			</div>
			<div>
				<label class="label" for="rType">{m.rule_type()}</label>
				<select class="input" id="rType" name="ruleType" bind:value={ruleTypeId}>
					{#each account?.ruleTypes ?? [] as t (t.id)}<option value={t.id}>{ruleKind(t.id)}</option
						>{/each}
				</select>
			</div>
			<div class={g.type === 'project' && s.phases.length ? '' : 'sm:col-span-2'}>
				<label class="label" for="rValue">{m.rule_value()}</label>
				<select class="input" id="rValue" name="value" required>
					{#each valueOptions as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
				</select>
			</div>
			{#if g.type === 'project' && s.phases.length}
				<div>
					<label class="label" for="rPhase">{m.rule_phase()}</label>
					<select class="input" id="rPhase" name="phaseId">
						<option value="">{m.rule_phase_goal()}</option>
						{#each s.phases as p (p.id)}<option value={p.id}>{p.title}</option>{/each}
					</select>
				</div>
			{/if}
			<div class="sm:col-span-4"><button class="btn">{m.rule_add()}</button></div>
		</form>
	{/if}
</section>

<section class="mb-6 flex flex-col gap-3">
	<h2 class="section-title">{m.notes_section()}</h2>
	<form method="POST" action="?/note" use:enhance class="flex gap-2">
		<input class="input" name="body" required />
		<button class="btn shrink-0">{m.add_note()}</button>
	</form>
	{#each data.notes as n (n.id)}
		<div class="card">
			<div class="whitespace-pre-wrap">{n.body}</div>
			<div class="muted mt-1">{fmtDateTime(n.createdAt, data.user.timezone)}</div>
		</div>
	{/each}
</section>

<form method="POST" action="?/delete" use:enhance={confirmDelete}>
	<button class="btn-danger">{m.delete()}</button>
</form>
