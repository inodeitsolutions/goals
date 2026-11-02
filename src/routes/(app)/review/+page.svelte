<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import DigestView from '../../../lib/components/DigestView.svelte';
	import { fmtDate, fmtDayMonth } from '../../../lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let step = $state(0);
	const total = $derived(data.digests.length + 1); // goals + wrap-up
	const last = $derived(step >= data.digests.length);
	const current = $derived(data.digests[step]);
	const range = $derived(`${fmtDayMonth(data.weekStart)} – ${fmtDayMonth(data.weekEnd)}`);
</script>

<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
	<div>
		<h1 class="text-2xl font-semibold">{m.review_title()}</h1>
		<p class="muted">{range}</p>
	</div>
	<div class="flex gap-1">
		<a class={data.isLastWeek ? 'btn' : 'btn-ghost'} href="/review">{m.review_last_week()}</a>
		<a
			class={data.weekStart === data.thisWeekStart ? 'btn' : 'btn-ghost'}
			href={`/review?week=${data.thisWeekStart}`}>{m.review_this_week()}</a
		>
	</div>
</div>

{#if data.completed}
	<p class="mb-4 text-emerald-700 dark:text-emerald-400">✓ {m.review_completed()}</p>
	<div class="grid gap-4">
		{#each data.digests as d (d.goalId)}
			<section class="card flex flex-col gap-3">
				<DigestView {d} />
				{#if data.focusByGoal[d.goalId]}
					<div>
						<div class="label">{m.review_focus()}</div>
						<p class="whitespace-pre-wrap">{data.focusByGoal[d.goalId]}</p>
					</div>
				{/if}
			</section>
		{/each}
		{#if data.notes}
			<section class="card"><p class="whitespace-pre-wrap">{data.notes}</p></section>
		{/if}
	</div>
{:else if data.digests.length === 0}
	<p class="muted">{m.review_empty()}</p>
{:else}
	<div class="mb-3 flex items-center gap-2">
		<div class="h-2 flex-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
			<div
				class="h-full bg-neutral-900 dark:bg-neutral-100"
				style="width:{((step + 1) / total) * 100}%"
			></div>
		</div>
		<span class="muted shrink-0">{m.review_step({ n: step + 1, total })}</span>
	</div>

	{#if !last && current}
		{#key current.goalId}
			<form
				method="POST"
				action="?/saveItem"
				class="card flex max-w-2xl flex-col gap-4"
				use:enhance={() =>
					async ({ result, update }) => {
						await update({ reset: false });
						if (result.type === 'success') step += 1;
					}}
			>
				<input type="hidden" name="weekStart" value={data.weekStart} />
				<input type="hidden" name="goalId" value={current.goalId} />
				<DigestView d={current} editable />

				{#if data.prevFocus[current.goalId]}
					<div class="rounded-lg bg-neutral-100 p-3 text-sm dark:bg-neutral-800">
						<div class="muted mb-1">
							{m.review_prev_focus({ date: fmtDate(data.prevFocus[current.goalId]!.weekStart) })}
						</div>
						<p class="whitespace-pre-wrap">{data.prevFocus[current.goalId]!.focus}</p>
					</div>
				{/if}

				<div>
					<label class="label" for="focus">{m.review_focus()}</label>
					<textarea class="input" id="focus" name="focus" rows="3"
						>{data.focusByGoal[current.goalId] ?? ''}</textarea
					>
				</div>
				{#if form && 'invalid' in form}<p class="text-sm text-red-600">!</p>{/if}
				<div class="flex gap-2">
					<button type="button" class="btn-ghost" disabled={step === 0} onclick={() => (step -= 1)}
						>{m.review_prev()}</button
					>
					<button type="button" class="btn-ghost" onclick={() => (step += 1)}
						>{m.review_skip()}</button
					>
					<button class="btn">{m.review_save_next()}</button>
				</div>
			</form>
		{/key}
	{:else}
		<form method="POST" action="?/finish" class="card flex max-w-2xl flex-col gap-4">
			<h2 class="text-lg font-semibold">{m.review_final_title()}</h2>
			<ul class="flex flex-col gap-2">
				{#each data.digests as d (d.goalId)}
					<li class="text-sm">
						<span class="font-medium">{d.title}</span>
						{#if data.savedGoalIds.includes(d.goalId)}<span class="text-emerald-600"> ✓</span>{/if}
						{#if data.focusByGoal[d.goalId]}<div class="muted">
								{data.focusByGoal[d.goalId]}
							</div>{/if}
					</li>
				{/each}
			</ul>
			<input type="hidden" name="weekStart" value={data.weekStart} />
			<div>
				<label class="label" for="notes">{m.review_notes_label()}</label>
				<textarea class="input" id="notes" name="notes" rows="3">{data.notes}</textarea>
			</div>
			<div class="flex gap-2">
				<button type="button" class="btn-ghost" onclick={() => (step -= 1)}
					>{m.review_prev()}</button
				>
				<button class="btn">{m.review_finish()}</button>
			</div>
		</form>
	{/if}
{/if}

{#if data.history.length}
	<section class="mt-8">
		<h2 class="mb-2 font-semibold">{m.review_history()}</h2>
		<ul class="divide-y divide-neutral-200 dark:divide-neutral-800">
			{#each data.history as h (h.weekStart)}
				<li class="flex items-center justify-between py-2">
					<a class="hover:underline" href={`/review?week=${h.weekStart}`}>{fmtDate(h.weekStart)}</a>
					<span class="muted">{h.completed ? '✓' : m.review_in_progress()}</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}
