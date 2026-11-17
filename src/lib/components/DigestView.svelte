<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate, fmtNumber } from '../format';
	import { metricName } from '../metric-labels';
	import type { GoalDigest } from '../server/services/review';

	let { d, editable = false }: { d: GoalDigest; editable?: boolean } = $props();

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
</script>

<div class="flex flex-col gap-3">
	<div class="flex items-start justify-between gap-2">
		<h2 class="text-lg font-semibold">{d.title}</h2>
		<span class="badge {badge} shrink-0">{statusLabel}</span>
	</div>

	{#each d.metrics as mt (mt.metricId)}
		<div class="text-sm">
			<div class="flex flex-wrap justify-between gap-2">
				<span class="font-medium">{metricName({ name: mt.name, catalogKey: mt.catalogKey })}</span>
				<span class="muted tabular-nums">
					{#if mt.entries > 0 && mt.first !== null && mt.last !== null}
						{fmtNumber(mt.first, mt.decimals)} → {fmtNumber(mt.last, mt.decimals)}
						{mt.unit}
						{#if mt.change !== null && mt.entries > 1}({signed(mt.change, mt.decimals)}){/if}
						· {m.review_entries({ n: mt.entries })}
					{:else}
						{m.review_no_entries()}
					{/if}
				</span>
			</div>
			{#if mt.current !== null}
				<div class="muted">
					{m.current_value({ value: fmtNumber(mt.current, mt.decimals), unit: mt.unit })} ·
					{m.target_value_line({ value: fmtNumber(mt.target, mt.decimals), unit: mt.unit })}
				</div>
			{/if}
			{#if editable && mt.entries === 0}
				<label class="mt-2 block">
					<span class="label">{m.review_missing_metric()}</span>
					<input
						class="input max-w-40"
						name={`m_${mt.metricId}`}
						inputmode="decimal"
						placeholder={mt.unit}
					/>
				</label>
			{/if}
		</div>
	{/each}

	{#if d.habit}
		<div class="text-sm">{m.review_habit({ done: d.habit.done, target: d.habit.target })}</div>
	{/if}

	{#if (d.type !== 'metric' && d.type !== 'habit') || d.tasksDone > 0 || d.openTasks > 0}
		<div class="text-sm">
			<div>{m.review_tasks_done({ n: d.tasksDone })}</div>
			{#if d.tasksDoneTitles.length}
				<ul class="muted ml-4 list-disc">
					{#each d.tasksDoneTitles as t, i (i)}<li>{t}</li>{/each}
				</ul>
			{/if}
			<div class="muted">{m.review_tasks_open({ open: d.openTasks, overdue: d.overdueTasks })}</div>
		</div>
	{/if}

	{#if d.phasesDone.length}
		<div class="text-sm">{m.review_phases_done({ titles: d.phasesDone.join(', ') })}</div>
	{/if}
	{#if d.phasesLate.length}
		<div class="error-text">
			{m.review_phases_late({ titles: d.phasesLate.join(', ') })}
		</div>
	{/if}
	{#if d.phasesDueSoon.length}
		<div class="text-sm">
			{m.review_phases_soon({
				titles: d.phasesDueSoon.map((p) => `${p.title} (${fmtDate(p.dueDate)})`).join(', ')
			})}
		</div>
	{/if}
	{#if d.notes}<div class="muted text-sm">{m.review_notes({ n: d.notes })}</div>{/if}
</div>
