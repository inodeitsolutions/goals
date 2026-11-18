<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDuration } from '../format';
	import Icon from './Icon.svelte';

	// Effort estimate for one task: quick values, a custom number of minutes, or none.
	let {
		taskId,
		action,
		current = null,
		align = 'right'
	}: {
		taskId: string;
		/** Form action that takes `id` and `minutes` ('' = no estimate). */
		action: string;
		current?: number | null;
		/** Which edge of the trigger the menu lines up with. */
		align?: 'left' | 'right';
	} = $props();

	let open = $state(false);
	const choices = [15, 30, 60, 120, 240];
</script>

<details class="relative" bind:open>
	<summary
		class="flex h-6 min-w-6 cursor-pointer list-none items-center justify-center gap-1 rounded-md px-1 text-xs whitespace-nowrap text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 [&::-webkit-details-marker]:hidden {current
			? 'font-medium text-neutral-600 dark:text-neutral-300'
			: ''}"
		title={m.task_estimate()}
		aria-label={m.task_estimate()}
	>
		<Icon name="clock" class="size-3.5" />
		{#if current}{fmtDuration(current)}{/if}
	</summary>
	<form
		method="POST"
		{action}
		use:enhance={() => {
			open = false;
			return async ({ update }) => update({ reset: false });
		}}
		class="absolute {align === 'left'
			? 'left-0'
			: 'right-0'} z-30 mt-1 flex w-56 flex-col gap-0.5 rounded-xl border border-neutral-200 bg-white p-1.5 text-sm shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
	>
		<input type="hidden" name="id" value={taskId} />
		<div class="grid grid-cols-3 gap-1">
			{#each choices as c (c)}
				<button
					name="minutes"
					value={String(c)}
					disabled={current === c}
					class="rounded-lg px-2 py-1.5 hover:bg-neutral-100 disabled:opacity-40 dark:hover:bg-neutral-800"
					>{fmtDuration(c)}</button
				>
			{/each}
			<button
				name="minutes"
				value=""
				disabled={!current}
				class="rounded-lg px-2 py-1.5 hover:bg-neutral-100 disabled:opacity-40 dark:hover:bg-neutral-800"
				>{m.estimate_none()}</button
			>
		</div>
		<div class="mt-1 flex gap-1 border-t border-neutral-100 pt-1.5 dark:border-neutral-800">
			<input
				class="input min-w-0 flex-1 px-2 py-1 text-sm"
				type="number"
				name="custom"
				min="1"
				max="1440"
				placeholder={m.estimate_minutes()}
				aria-label={m.estimate_minutes()}
			/>
			<button class="btn-ghost shrink-0 px-2 py-1" name="minutes" value="__pick"
				>{m.estimate_apply()}</button
			>
		</div>
	</form>
</details>
