<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { buildTimeline, type TimelinePhaseInput } from '../core/timeline';
	import { fmtDayMonth, fmtMonthYear } from '../format';

	let {
		phases,
		goalStart = null,
		goalDeadline = null,
		today
	}: {
		phases: TimelinePhaseInput[];
		goalStart?: string | null;
		goalDeadline?: string | null;
		today: string;
	} = $props();

	const tl = $derived(buildTimeline(phases, { goalStart, goalDeadline, today }));

	const color = {
		done: 'bg-emerald-500',
		late: 'bg-red-500',
		at_risk: 'bg-amber-500',
		on_track: 'bg-blue-500',
		upcoming: 'bg-neutral-400 dark:bg-neutral-600'
	} as const;
</script>

{#if tl}
	<div class="card">
		<div class="mb-2 font-medium">{m.timeline_title()}</div>
		<div class="relative">
			<!-- month ticks -->
			<div class="relative mb-1 h-5 text-xs text-neutral-500">
				{#each tl.months as mo (mo.date)}
					<span class="absolute -translate-x-1/2 whitespace-nowrap" style="left:{mo.leftPct}%"
						>{fmtMonthYear(mo.date)}</span
					>
				{/each}
			</div>

			<div class="relative flex flex-col gap-2 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900">
				{#each tl.months as mo (mo.date)}
					<div
						class="absolute inset-y-0 w-px bg-neutral-300 dark:bg-neutral-700"
						style="left:{mo.leftPct}%"
					></div>
				{/each}

				{#each tl.bars as b (b.id)}
					<div class="relative h-7">
						<div
							class="absolute top-0 flex h-7 items-center overflow-hidden rounded px-2 text-xs text-white {color[
								b.status
							]}"
							style="left:{b.leftPct}%;width:{b.widthPct}%"
							title="{b.title}: {fmtDayMonth(b.start)} – {fmtDayMonth(b.end)}"
						>
							<span class="truncate">{b.title}</span>
						</div>
					</div>
				{/each}

				{#if tl.deadlinePct !== null}
					<div
						class="absolute inset-y-0 border-l-2 border-dashed border-emerald-600"
						style="left:{tl.deadlinePct}%"
						title={m.timeline_deadline()}
					></div>
				{/if}
				{#if tl.todayPct !== null}
					<div
						class="absolute inset-y-0 w-0.5 bg-blue-600"
						style="left:{tl.todayPct}%"
						title={m.timeline_today()}
					></div>
				{/if}
			</div>
		</div>
		<div class="muted mt-2 flex flex-wrap gap-3 text-xs">
			<span
				><span class="mr-1 inline-block size-2 rounded-sm bg-blue-600"
				></span>{m.timeline_today()}</span
			>
			{#if tl.deadlinePct !== null}
				<span
					><span class="mr-1 inline-block h-2 w-0 border-l-2 border-dashed border-emerald-600"
					></span>{m.timeline_deadline()}</span
				>
			{/if}
		</div>
	</div>
{/if}
