<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import QuarterDigestView from '../../../../lib/components/QuarterDigestView.svelte';
	import ReviewTabs from '../../../../lib/components/ReviewTabs.svelte';
	import { quarterOf, type Quarter } from '../../../../lib/core/quarter';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let step = $state(0);
	const total = $derived(data.digests.length + 1); // goals + wrap-up
	const last = $derived(step >= data.digests.length);
	const current = $derived(data.digests[step]);
	const label = (q: Pick<Quarter, 'q' | 'year'>) => m.quarter_label({ q: q.q, year: q.year });
</script>

<ReviewTabs active="quarter" />

<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
	<div>
		<h1 class="page-title">{m.quarter_title()}</h1>
		<p class="muted">{label(data.quarter)}</p>
	</div>
	<div class="seg">
		<a
			class="seg-item {data.quarter.start === data.lastQuarterStart ? 'seg-on' : ''}"
			href="/review/quarter">{m.quarter_last()}</a
		>
		<a
			class="seg-item {data.quarter.start === data.thisQuarterStart ? 'seg-on' : ''}"
			href={`/review/quarter?q=${data.thisQuarterStart}`}>{m.quarter_this()}</a
		>
	</div>
</div>

{#if data.completed}
	<p class="mb-4 text-emerald-700 dark:text-emerald-400">✓ {m.review_completed()}</p>
	<div class="grid gap-4">
		{#each data.digests as d (d.goalId)}
			<section class="card flex flex-col gap-3">
				<QuarterDigestView {d} />
				{#if data.intentionByGoal[d.goalId]}
					<div>
						<div class="label">{m.quarter_intention()}</div>
						<p class="whitespace-pre-wrap">{data.intentionByGoal[d.goalId]}</p>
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
		<div class="progress flex-1">
			<div class="progress-bar" style="width:{((step + 1) / total) * 100}%"></div>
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
				<input type="hidden" name="quarterStart" value={data.quarter.start} />
				<input type="hidden" name="goalId" value={current.goalId} />
				<QuarterDigestView d={current} />

				{#if data.prevIntention[current.goalId]}
					{@const prev = data.prevIntention[current.goalId]!}
					<div class="rounded-lg bg-neutral-100 p-3 text-sm dark:bg-neutral-800">
						<div class="muted mb-1">
							{m.quarter_prev_intention({ quarter: label(quarterOf(prev.quarterStart)) })}
						</div>
						<p class="whitespace-pre-wrap">{prev.intention}</p>
					</div>
				{/if}

				<div>
					<label class="label" for="intention">{m.quarter_intention()}</label>
					<textarea class="input" id="intention" name="intention" rows="3" maxlength="4000"
						>{data.intentionByGoal[current.goalId] ?? ''}</textarea
					>
				</div>
				{#if form && 'invalid' in form}<p class="error-text">{m.form_invalid()}</p>{/if}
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
						{#if data.intentionByGoal[d.goalId]}<div class="muted">
								{data.intentionByGoal[d.goalId]}
							</div>{/if}
					</li>
				{/each}
			</ul>
			<input type="hidden" name="quarterStart" value={data.quarter.start} />
			<div>
				<label class="label" for="notes">{m.quarter_notes_label()}</label>
				<textarea class="input" id="notes" name="notes" rows="3" maxlength="4000"
					>{data.notes}</textarea
				>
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
		<ul class="card divide-y divide-neutral-100 py-1 dark:divide-neutral-800">
			{#each data.history as h (h.quarter.start)}
				<li class="flex items-center justify-between py-2">
					<a class="hover:underline" href={`/review/quarter?q=${h.quarter.start}`}
						>{label(h.quarter)}</a
					>
					<span class="muted">{h.completed ? '✓' : m.review_in_progress()}</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}
