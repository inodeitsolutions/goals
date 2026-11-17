<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { addDays } from '../core/calendar';
	import { fmtDayMonth, fmtDayNumber, fmtWeekday } from '../format';
	import Icon from './Icon.svelte';
	import type { HabitSummary } from '../server/services/goal-summary';

	// Last and this week as clickable days, plus a small chart of the last weeks.
	let { habit, goalId, action }: { habit: HabitSummary; goalId: string; action: string } = $props();

	const done = $derived(new Set(habit.days));
	const rows = $derived(
		habit.weeks.slice(-2).map((w) => Array.from({ length: 7 }, (_, i) => addDays(w.start, i)))
	);
</script>

<div class="card flex flex-col gap-4">
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<h2 class="font-semibold">{m.habit_log()}</h2>
		<span class="text-sm tabular-nums">
			<span class="font-medium">{m.habit_week({ done: habit.done, target: habit.target })}</span>
			<span class="muted"> · {m.habit_streak({ n: habit.streak })}</span>
		</span>
	</div>

	<div class="flex flex-col gap-1.5">
		{#each rows as days, r (r)}
			<div class="grid grid-cols-7 gap-1.5">
				{#each days as d (d)}
					{@const on = done.has(d)}
					{@const future = d > habit.today}
					<form method="POST" {action} use:enhance>
						<input type="hidden" name="goalId" value={goalId} />
						<input type="hidden" name="day" value={d} />
						<input type="hidden" name="done" value={on ? '0' : '1'} />
						<button
							disabled={future}
							aria-pressed={on}
							title={fmtDayMonth(d)}
							class="flex w-full flex-col items-center rounded-lg border py-1.5 text-xs transition disabled:opacity-35 {on
								? 'border-emerald-500 bg-emerald-500 text-white dark:border-emerald-600 dark:bg-emerald-600'
								: 'border-neutral-200 hover:border-emerald-500 dark:border-neutral-700'} {d ===
							habit.today
								? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-neutral-900'
								: ''}"
						>
							<span class="opacity-75">{fmtWeekday(d)}</span>
							<span class="flex h-5 items-center font-medium tabular-nums">
								{#if on}<Icon name="check" class="size-4" />{:else}{fmtDayNumber(d)}{/if}
							</span>
						</button>
					</form>
				{/each}
			</div>
		{/each}
		<p class="muted text-xs">{m.habit_hint()}</p>
	</div>

	<div>
		<h3 class="muted mb-2 text-xs font-medium">{m.habit_history()}</h3>
		<div class="flex h-20 items-end gap-1.5">
			{#each habit.weeks as w, i (w.start)}
				{@const current = i === habit.weeks.length - 1}
				<div
					class="flex h-full flex-1 flex-col items-center justify-end gap-1"
					title={`${fmtDayMonth(w.start)}: ${w.done}/${habit.target}`}
				>
					<span class="text-[10px] text-neutral-500 tabular-nums">{w.done}</span>
					<div
						class="w-full rounded-t {w.met
							? 'bg-emerald-500'
							: current
								? 'bg-blue-300 dark:bg-blue-800'
								: 'bg-neutral-300 dark:bg-neutral-700'}"
						style="height:{Math.min(100, Math.max(4, (w.done / habit.target) * 75))}%"
					></div>
				</div>
			{/each}
		</div>
	</div>
</div>
