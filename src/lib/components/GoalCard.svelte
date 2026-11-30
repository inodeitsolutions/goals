<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { goalTypeLabel } from '../goal-type';
	import { fmtDate, fmtNumber } from '../format';
	import Icon from './Icon.svelte';
	import { addDays } from '../core/calendar';
	import { metricName } from '../metric-labels';
	import type { GoalSummary } from '../server/services/goal-summary';

	let { s }: { s: GoalSummary & { openCount: number; completedCount: number } } = $props();

	const typeLabel = $derived(goalTypeLabel(s.type));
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
	// The bar carries the status colour, so a glance at the dashboard shows what needs work.
	const barColor = $derived(
		{
			on_track: 'bg-emerald-500',
			behind: 'bg-red-500',
			inactive: 'bg-amber-500',
			no_data: 'bg-neutral-400 dark:bg-neutral-600'
		}[s.status]
	);
	const pct = $derived(s.progress === null ? null : Math.round(s.progress * 100));
</script>

<a href={`/goals/${s.goal.id}`} class="card card-link flex flex-1 flex-col gap-3">
	<div class="flex items-start justify-between gap-2">
		<div class="min-w-0">
			<div
				class="text-xs font-medium tracking-wide text-neutral-500 uppercase dark:text-neutral-400"
			>
				{typeLabel}
			</div>
			<h2 class="text-lg leading-snug font-semibold tracking-tight">{s.goal.title}</h2>
		</div>
		<span class="badge {badge} shrink-0">{statusLabel}</span>
	</div>

	{#if pct !== null}
		<div class="flex items-center gap-2">
			<div class="progress flex-1">
				<div class="h-full rounded-full {barColor}" style="width:{pct}%"></div>
			</div>
			<span class="w-9 text-right text-xs font-medium tabular-nums">{pct}%</span>
		</div>
	{/if}

	{#each s.metrics as mt (mt.goalMetricId)}
		<div class="text-sm">
			<div class="flex justify-between gap-2">
				<span>{metricName(mt.metric)}</span>
				<span class="tabular-nums">
					<span class="font-medium"
						>{mt.current === null ? '–' : fmtNumber(mt.current, mt.metric.decimals)}</span
					>
					<span class="text-neutral-400">→</span>
					{fmtNumber(mt.target, mt.metric.decimals)}
					{mt.metric.unit}
				</span>
			</div>
			{#if mt.reached}
				<div class="muted">{m.eta_reached()}</div>
			{:else if mt.etaIso}
				<div class="muted">{m.eta_text({ date: fmtDate(mt.etaIso) })}</div>
			{:else if mt.trendAway}
				<div class="text-sm text-red-600 dark:text-red-400">{m.trend_away()}</div>
			{/if}
		</div>
	{/each}

	{#if s.habit}
		{@const h = s.habit}
		<div class="flex items-center justify-between gap-2 text-sm">
			<span class="flex gap-1" aria-hidden="true">
				{#each Array.from({ length: 7 }, (_, i) => addDays(h.weeks.at(-1)!.start, i)) as d (d)}
					<span
						class="size-2.5 rounded-full {h.days.includes(d)
							? 'bg-emerald-500'
							: d > h.today
								? 'border border-neutral-300 dark:border-neutral-700'
								: 'bg-neutral-300 dark:bg-neutral-700'}"
					></span>
				{/each}
			</span>
			<span class="muted tabular-nums">{m.habit_streak({ n: h.streak })}</span>
		</div>
	{/if}

	<div
		class="muted mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-100 pt-3 dark:border-neutral-800"
	>
		{#if s.nextDeadline || !s.habit}
			<span class="flex items-center gap-1.5">
				<Icon name="calendar" class="size-3.5" />
				{s.nextDeadline ? m.next_deadline({ date: fmtDate(s.nextDeadline) }) : m.no_deadline()}
			</span>
		{/if}
		{#if s.habit}
			<span>{m.habit_week({ done: s.habit.done, target: s.habit.target })}</span>
		{/if}
		{#if s.type === 'area'}
			<span
				>{m.area_open_count({ n: s.openCount })} · {m.area_done_week({ n: s.doneThisWeek })}</span
			>
		{:else if s.openCount + s.completedCount > 0}
			<span class="flex items-center gap-1.5">
				<Icon name="tasks" class="size-3.5" />
				{m.tasks_progress({ done: s.completedCount, total: s.openCount + s.completedCount })}
			</span>
		{/if}
		{#if s.type === 'project' && s.phases.length}
			<span>{m.phases_done({ done: donePhases, total: s.phases.length })}</span>
		{/if}
	</div>
</a>
