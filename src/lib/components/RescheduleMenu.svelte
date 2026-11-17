<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { addDays, weekDays } from '../core/calendar';
	import Icon from './Icon.svelte';

	// Small "move to..." menu for one task: quick days, no date, or a picked date.
	let {
		taskId,
		action,
		today,
		weekStart,
		current = null
	}: {
		taskId: string;
		/** Form action that takes `id` and `dueDate` ('' = no date). */
		action: string;
		today: string;
		weekStart: 0 | 1;
		current?: string | null;
	} = $props();

	let open = $state(false);
	const choices = $derived([
		{ label: m.nav_today(), value: today },
		{ label: m.move_tomorrow(), value: addDays(today, 1) },
		{ label: m.move_next_week(), value: weekDays(addDays(today, 7), weekStart)[0] },
		{ label: m.col_no_date(), value: '' }
	]);
</script>

<details class="relative" bind:open>
	<summary
		class="flex size-6 cursor-pointer list-none items-center justify-center rounded-md text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 [&::-webkit-details-marker]:hidden"
		title={m.task_move()}
		aria-label={m.task_move()}
	>
		<Icon name="calendar" class="size-3.5" />
	</summary>
	<form
		method="POST"
		{action}
		use:enhance={() => {
			open = false;
			return async ({ update }) => update({ reset: false });
		}}
		class="absolute right-0 z-30 mt-1 flex w-60 flex-col gap-0.5 rounded-xl border border-neutral-200 bg-white p-1.5 text-sm shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
	>
		<input type="hidden" name="id" value={taskId} />
		{#each choices as c (c.label)}
			<button
				name="dueDate"
				value={c.value}
				disabled={(current ?? '') === c.value}
				class="rounded-lg px-2.5 py-1.5 text-left hover:bg-neutral-100 disabled:opacity-40 dark:hover:bg-neutral-800"
				>{c.label}</button
			>
		{/each}
		<div class="mt-1 flex gap-1 border-t border-neutral-100 pt-1.5 dark:border-neutral-800">
			<input
				class="input min-w-0 flex-1 px-2 py-1 text-sm"
				type="date"
				name="pick"
				value={current ?? ''}
				aria-label={m.task_due_date()}
			/>
			<button class="btn-ghost shrink-0 px-2 py-1" name="dueDate" value="__pick"
				>{m.move_apply()}</button
			>
		</div>
	</form>
</details>
