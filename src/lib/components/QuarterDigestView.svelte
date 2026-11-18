<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDayMonth, fmtNumber, intlLocale } from '../format';
	import { metricName } from '../metric-labels';
	import Sparkline from './Sparkline.svelte';
	import type { QuarterDigest } from '../server/services/quarter-review';

	let { d }: { d: QuarterDigest } = $props();

	const badge = $derived(
		{ on_track: 'badge-ok', behind: 'badge-bad', inactive: 'badge-warn', no_data: 'badge-idle' }[
			d.status
		]
	);
	const statusLabel = $derived(
		d.status === 'on_track'
			? m.status_on_track()
			: d.status === 'behind'
				? m.status_behind()
				: d.status === 'inactive'
					? m.status_inactive_short()
					: m.status_no_data()
	);
	const signed = (n: number, dec: number) => `${n > 0 ? '+' : ''}${fmtNumber(n, dec)}`;
	const pct = (p: number) => Math.round(p * 100);
	const monthName = (day: string) =>
		new Intl.DateTimeFormat(intlLocale(), { month: 'short', timeZone: 'UTC' }).format(
			new Date(`${day}T00:00:00Z`)
		);
	const maxMonth = $derived(Math.max(1, ...d.tasksByMonth.map((x) => x.done)));
</script>

<div class="flex flex-col gap-4">
	<div class="flex items-start justify-between gap-2">
		<div>
			<h2 class="text-lg font-semibold">{d.title}</h2>
			{#if d.progress !== null}
				<div class="muted text-sm">{m.quarter_progress({ pct: pct(d.progress) })}</div>
			{/if}
		</div>
		<span class="badge {badge} shrink-0">{statusLabel}</span>
	</div>

	{#each d.metrics as mt (mt.metricId)}
		<div class="flex flex-wrap items-center justify-between gap-3 text-sm">
			<div class="min-w-0">
				<div class="font-medium">{metricName({ name: mt.name, catalogKey: mt.catalogKey })}</div>
				<div class="muted tabular-nums">
					{#if mt.start !== null && mt.end !== null && mt.entries > 0}
						{fmtNumber(mt.start, mt.decimals)} → {fmtNumber(mt.end, mt.decimals)}
						{mt.unit}
						{#if mt.change !== null}
							<span
								class={mt.toward === true
									? 'text-emerald-600 dark:text-emerald-400'
									: mt.toward === false
										? 'text-red-600 dark:text-red-400'
										: ''}>({signed(mt.change, mt.decimals)})</span
							>
						{/if}
						· {m.review_entries({ n: mt.entries })}
					{:else}
						{m.review_no_entries()}
					{/if}
				</div>
				{#if mt.progressStart !== null && mt.progressEnd !== null && mt.entries > 0}
					<div class="muted text-xs">
						{m.quarter_metric_progress({
							from: pct(mt.progressStart),
							to: pct(mt.progressEnd)
						})}
					</div>
				{/if}
			</div>
			<Sparkline points={mt.points} good={mt.toward} />
		</div>
	{/each}

	{#if d.habit}
		<div class="text-sm">
			<div class="mb-2">
				{m.quarter_habit({ met: d.habit.met, total: d.habit.weeks.length })}
			</div>
			<div class="flex h-12 items-end gap-1" aria-hidden="true">
				{#each d.habit.weeks as w (w.start)}
					<div
						class="flex-1 rounded-t {w.met
							? 'bg-emerald-500'
							: 'bg-neutral-300 dark:bg-neutral-700'}"
						style="height:{Math.min(100, Math.max(6, (w.done / d.habit.target) * 75))}%"
						title={`${fmtDayMonth(w.start)}: ${w.done}/${d.habit.target}`}
					></div>
				{/each}
			</div>
		</div>
	{/if}

	{#if d.type !== 'metric' && d.type !== 'habit'}
		<div class="text-sm">
			<div>{m.review_tasks_done({ n: d.tasksDone })}</div>
			<div class="muted mt-2 mb-1 text-xs">{m.quarter_months()}</div>
			<div class="flex items-end gap-3">
				{#each d.tasksByMonth as mo (mo.month)}
					<div class="flex w-12 flex-col items-center gap-1">
						<span class="text-xs tabular-nums">{mo.done}</span>
						<div class="flex h-10 w-full items-end">
							<div
								class="w-full rounded-t bg-blue-500"
								style="height:{Math.max(4, (mo.done / maxMonth) * 100)}%"
							></div>
						</div>
						<span class="muted text-xs">{monthName(mo.month)}</span>
					</div>
				{/each}
			</div>
		</div>
	{/if}

	{#if d.phasesDone.length}
		<div class="text-sm">{m.review_phases_done({ titles: d.phasesDone.join(', ') })}</div>
	{/if}
	{#if d.phasesMissed.length}
		<div class="error-text">{m.quarter_phases_missed({ titles: d.phasesMissed.join(', ') })}</div>
	{/if}
	{#if d.notes}<div class="muted text-sm">{m.quarter_notes({ n: d.notes })}</div>{/if}
</div>
