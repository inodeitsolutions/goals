<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate, fmtNumber } from '../format';
	import { metricName } from '../metric-labels';
	import type { GoalSummary } from '../server/services/goal-summary';

	let { s }: { s: GoalSummary & { openCount: number; completedCount: number } } = $props();

	const typeLabel = $derived(
		s.type === 'metric' ? m.type_metric() : s.type === 'project' ? m.type_project() : m.type_area()
	);
	const badge = $derived(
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
	const donePhases = $derived(s.phases.filter((p) => p.done).length);
</script>

<a
	href={`/goals/${s.goal.id}`}
	class="card flex flex-col gap-3 hover:border-neutral-400 dark:hover:border-neutral-600"
>
	<div class="flex items-start justify-between gap-2">
		<div>
			<div class="muted">{typeLabel}</div>
			<h2 class="text-lg leading-tight font-semibold">{s.goal.title}</h2>
		</div>
		<span class="badge {badge} shrink-0">{statusLabel}</span>
	</div>

	{#if s.progress !== null}
		<div class="h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
			<div
				class="h-full bg-neutral-900 dark:bg-neutral-100"
				style="width:{Math.round(s.progress * 100)}%"
			></div>
		</div>
	{/if}

	{#each s.metrics as mt (mt.goalMetricId)}
		<div class="text-sm">
			<div class="flex justify-between gap-2">
				<span>{metricName(mt.metric)}</span>
				<span class="tabular-nums">
					{mt.current === null ? '–' : fmtNumber(mt.current, mt.metric.decimals)} → {fmtNumber(
						mt.target,
						mt.metric.decimals
					)}
					{mt.metric.unit}
				</span>
			</div>
			{#if mt.reached}
				<div class="muted">{m.eta_reached()}</div>
			{:else if mt.etaIso}
				<div class="muted">{m.eta_text({ date: fmtDate(mt.etaIso) })}</div>
			{:else if mt.trendAway}
				<div class="muted">{m.trend_away()}</div>
			{/if}
		</div>
	{/each}

	{#if s.type === 'area'}
		<div class="muted">
			{m.area_open_count({ n: s.openCount })} · {m.area_done_week({ n: s.doneThisWeek })}
		</div>
	{:else if s.openCount + s.completedCount > 0}
		<div class="muted">
			{m.tasks_progress({ done: s.completedCount, total: s.openCount + s.completedCount })}
		</div>
	{/if}

	{#if s.type === 'project' && s.phases.length}
		<div class="muted">{m.phases_done({ done: donePhases, total: s.phases.length })}</div>
	{/if}

	<div class="muted">
		{s.nextDeadline ? m.next_deadline({ date: fmtDate(s.nextDeadline) }) : m.no_deadline()}
	</div>
</a>
