<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import MetricChart from '../../../../lib/components/MetricChart.svelte';
	import { fmtDateTime, fmtNumber } from '../../../../lib/format';
	import { metricName } from '../../../../lib/metric-labels';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const hasPoints = $derived(data.series.some((s) => s.points.length > 0));
</script>

<a class="link-quiet" href="/metrics">← {m.back()}</a>
<div class="mb-4 flex flex-wrap items-baseline justify-between gap-2">
	<h1 class="page-title">
		{metricName(data.metric)} <span class="muted">{data.metric.unit}</span>
	</h1>
	<form method="POST" action={data.metric.hidden ? '?/show' : '?/hide'} use:enhance>
		<button class="link-quiet" title={m.metric_hidden_hint()}
			>{data.metric.hidden ? m.metric_show() : m.metric_hide()}</button
		>
	</form>
</div>
{#if data.metric.hidden}<p class="muted mb-4">{m.metric_hidden_hint()}</p>{/if}

{#if hasPoints}
	<div class="card mb-6">
		{#key data.series.map((s) => s.metric.id + s.points.length).join()}
			<MetricChart
				series={data.series.map((s) => ({ name: metricName(s.metric), points: s.points }))}
			/>
		{/key}
	</div>
{/if}

<form method="POST" action="?/add" use:enhance class="card mb-6 grid max-w-xl gap-3 sm:grid-cols-4">
	<div>
		<label class="label" for="value">{m.entry_value()}</label>
		<input class="input" id="value" name="value" inputmode="decimal" required />
	</div>
	<div class="sm:col-span-2">
		<label class="label" for="when">{m.entry_when()}</label>
		<input class="input" id="when" name="when" type="datetime-local" />
	</div>
	<div class="sm:col-span-4">
		<label class="label" for="note">{m.entry_note()}</label>
		<input class="input" id="note" name="note" />
	</div>
	{#if form?.invalid}<p class="error-text sm:col-span-4">!</p>{/if}
	<div class="sm:col-span-4"><button class="btn">{m.entry_add()}</button></div>
</form>

<h2 class="section-title mb-2">{m.entries_title()}</h2>
{#if data.entries.length === 0}
	<p class="muted">{m.entries_empty()}</p>
{:else}
	<ul class="card divide-y divide-neutral-100 py-1 dark:divide-neutral-800">
		{#each data.entries as e (e.id)}
			<li class="flex items-center justify-between gap-2 py-2">
				<div>
					<span class="tabular-nums"
						>{fmtNumber(e.value, data.metric.decimals)} {data.metric.unit}</span
					>
					<span class="muted ml-2">{fmtDateTime(e.at, data.user.timezone)}</span>
					{#if e.note}<div class="muted">{e.note}</div>{/if}
				</div>
				<form
					method="POST"
					action="?/delete"
					use:enhance={({ cancel }) => {
						if (!confirm(m.confirm_delete())) cancel();
					}}
				>
					<input type="hidden" name="id" value={e.id} />
					<button class="link-quiet">{m.delete()}</button>
				</form>
			</li>
		{/each}
	</ul>
{/if}
