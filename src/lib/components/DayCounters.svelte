<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { dayWord } from '../counter-text';
	import { fmtDate, fmtDayMonth } from '../format';
	import type { CounterView } from '../server/services/counters';
	import Icon from './Icon.svelte';

	// Day counters ("no alcohol"): a ring per counter that fills toward the next milestone.
	// The page that renders this must spread `counterActions` into its form actions.
	let {
		counters,
		today,
		invalid = false
	}: { counters: CounterView[]; today: string; invalid?: boolean } = $props();

	let adding = $state(false);
	let openMenu = $state<string | null>(null);

	// The year is only worth showing once the run started in an earlier one.
	const since = (d: string) => (d.slice(0, 4) === today.slice(0, 4) ? fmtDayMonth(d) : fmtDate(d));

	// Ring geometry: radius 27 on a 64 box.
	const R = 27;
	const C = 2 * Math.PI * R;
</script>

<section>
	<div class="mb-2 flex items-center justify-between gap-2">
		<h2 class="section-title">{m.counters_title()}</h2>
		<button
			type="button"
			class="link-quiet flex items-center gap-1"
			onclick={() => (adding = !adding)}
		>
			<Icon name="plus" class="size-3.5" />{m.counter_add()}
		</button>
	</div>

	{#if adding}
		<form
			method="POST"
			action="?/counterAdd"
			class="card mb-3 flex flex-wrap items-end gap-3"
			use:enhance={() =>
				async ({ result, update }) => {
					await update();
					if (result.type === 'success') adding = false;
				}}
		>
			<div class="min-w-40 flex-1">
				<label class="label" for="counterTitle">{m.goal_title()}</label>
				<input
					class="input"
					id="counterTitle"
					name="title"
					maxlength="120"
					placeholder={m.counter_title_placeholder()}
					required
				/>
			</div>
			<div>
				<label class="label" for="counterStart">{m.counter_start()}</label>
				<input
					class="input"
					id="counterStart"
					name="startDate"
					type="date"
					value={today}
					required
				/>
			</div>
			<button class="btn">{m.add()}</button>
			{#if invalid}<p class="error-text w-full">{m.counter_invalid()}</p>{/if}
		</form>
	{/if}

	{#if counters.length === 0}
		{#if !adding}<p class="muted card">{m.counters_empty()}</p>{/if}
	{:else}
		<ul class="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
			{#each counters as c (c.id)}
				<li class="card flex items-center gap-3.5 p-3.5">
					<div class="relative size-16 shrink-0">
						<svg viewBox="0 0 64 64" class="size-16 -rotate-90" aria-hidden="true">
							<circle
								cx="32"
								cy="32"
								r={R}
								fill="none"
								stroke-width="5"
								class="stroke-neutral-200 dark:stroke-neutral-800"
							/>
							<circle
								cx="32"
								cy="32"
								r={R}
								fill="none"
								stroke-width="5"
								stroke-linecap="round"
								stroke-dasharray={C}
								stroke-dashoffset={C * (1 - c.ratio)}
								class="stroke-emerald-500 transition-[stroke-dashoffset] duration-500"
							/>
						</svg>
						<div class="absolute inset-0 flex flex-col items-center justify-center leading-none">
							<span class="text-xl font-semibold tabular-nums">{c.days}</span>
							<span class="mt-0.5 text-[0.65rem] text-neutral-500 dark:text-neutral-400"
								>{dayWord(c.days)}</span
							>
						</div>
					</div>

					<div class="min-w-0 flex-1">
						<div class="leading-snug font-medium break-words">{c.title}</div>
						<div class="muted text-xs">
							{#if c.startsIn > 0}
								{m.counter_starts_in({ n: c.startsIn })}
							{:else}
								{m.counter_since({ date: since(c.startDate) })}
							{/if}
						</div>
						<div class="mt-1 flex flex-wrap gap-x-2 text-xs text-neutral-500 dark:text-neutral-400">
							{#if c.startsIn === 0}
								<span class="text-emerald-700 dark:text-emerald-400"
									>{m.counter_to_next({ left: c.next - c.days, next: c.next })}</span
								>
							{/if}
							{#if c.best > c.days}<span>{m.counter_best({ n: c.best })}</span>{/if}
						</div>
					</div>

					<details
						class="relative self-start"
						open={openMenu === c.id}
						ontoggle={(e) => {
							if (e.currentTarget.open) openMenu = c.id;
							else if (openMenu === c.id) openMenu = null;
						}}
					>
						<summary
							class="flex size-6 cursor-pointer list-none items-center justify-center rounded-md text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 [&::-webkit-details-marker]:hidden"
							title={m.counter_menu()}
							aria-label={m.counter_menu()}
						>
							<Icon name="more" class="size-4" />
						</summary>
						<div
							class="absolute right-0 z-30 mt-1 flex w-48 flex-col gap-0.5 rounded-xl border border-neutral-200 bg-white p-1.5 text-sm shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
						>
							<form
								method="POST"
								action="?/counterRestart"
								use:enhance={({ cancel }) => {
									if (!confirm(m.counter_restart_confirm())) return cancel();
									openMenu = null;
								}}
							>
								<input type="hidden" name="id" value={c.id} />
								<button
									class="w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800"
									>{m.counter_restart()}</button
								>
							</form>
							<form
								method="POST"
								action="?/counterDelete"
								use:enhance={({ cancel }) => {
									if (!confirm(m.confirm_delete())) return cancel();
									openMenu = null;
								}}
							>
								<input type="hidden" name="id" value={c.id} />
								<button
									class="w-full rounded-lg px-2.5 py-1.5 text-left text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
									>{m.delete()}</button
								>
							</form>
						</div>
					</details>
				</li>
			{/each}
		</ul>
	{/if}
</section>
