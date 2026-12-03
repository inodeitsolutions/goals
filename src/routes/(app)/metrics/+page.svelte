<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { catalogMessageKey } from '../../../lib/core/metric-catalog';
	import { fmtDateTime, fmtNumber } from '../../../lib/format';
	import { metricName } from '../../../lib/metric-labels';
	import * as messages from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let mode = $state<'catalog' | 'custom'>('catalog');

	const lookup = messages as unknown as Record<string, (() => string) | undefined>;
	const catalogLabel = (key: string) => lookup[catalogMessageKey(key)]?.() ?? key;
</script>

<h1 class="page-title mb-4">{m.metrics_title()}</h1>

{#if data.metrics.length === 0}
	<p class="muted mb-4">{m.metrics_empty()}</p>
{:else}
	<div class="mb-6 grid gap-3 sm:grid-cols-2">
		{#each data.metrics as mt (mt.id)}
			<a
				href={`/metrics/${mt.id}`}
				class="card card-link flex items-baseline justify-between gap-2"
			>
				<div>
					<div class="font-medium">{metricName(mt)}</div>
					{#if mt.latest}<div class="muted">
							{fmtDateTime(mt.latest.at, data.user.timezone)}
						</div>{/if}
				</div>
				<div class="text-xl font-semibold tabular-nums">
					{mt.latest ? fmtNumber(mt.latest.value, mt.decimals) : '–'}
					<span class="muted">{mt.unit}</span>
				</div>
			</a>
		{/each}
	</div>
{/if}

{#if data.hidden.length > 0}
	<details class="mb-6">
		<summary class="muted cursor-pointer">{m.metrics_hidden({ count: data.hidden.length })}</summary
		>
		<ul class="card mt-2 divide-y divide-neutral-100 py-1 dark:divide-neutral-800">
			{#each data.hidden as mt (mt.id)}
				<li class="flex items-center justify-between gap-2 py-2">
					<a class="link-quiet" href={`/metrics/${mt.id}`}>{metricName(mt)}</a>
					<form method="POST" action="?/show" use:enhance>
						<input type="hidden" name="id" value={mt.id} />
						<button class="btn-ghost">{m.metric_show()}</button>
					</form>
				</li>
			{/each}
		</ul>
	</details>
{/if}

<section class="card max-w-xl">
	<h2 class="mb-3 font-semibold">{m.metric_new()}</h2>
	<div class="seg mb-3">
		<button
			type="button"
			class="seg-item {mode === 'catalog' ? 'seg-on' : ''}"
			aria-pressed={mode === 'catalog'}
			onclick={() => (mode = 'catalog')}>{m.metric_from_catalog()}</button
		>
		<button
			type="button"
			class="seg-item {mode === 'custom' ? 'seg-on' : ''}"
			aria-pressed={mode === 'custom'}
			onclick={() => (mode = 'custom')}>{m.metric_custom()}</button
		>
	</div>

	{#if mode === 'catalog'}
		<form method="POST" action="?/catalog" use:enhance class="flex gap-2">
			<select class="input" name="key" required>
				{#if data.canAddBp}<option value="group:bp">{m.group_bp()}</option>{/if}
				{#each data.catalog as c (c.key)}<option value={c.key}
						>{catalogLabel(c.key)}{c.unit ? ` (${c.unit})` : ''}</option
					>{/each}
			</select>
			<button class="btn shrink-0">{m.add()}</button>
		</form>
	{:else}
		<form method="POST" action="?/custom" use:enhance class="grid grid-cols-3 gap-2">
			<div class="col-span-3 sm:col-span-1">
				<label class="label" for="cname">{m.metric_name()}</label>
				<input class="input" id="cname" name="name" required />
			</div>
			<div>
				<label class="label" for="cunit">{m.metric_unit()}</label>
				<input class="input" id="cunit" name="unit" />
			</div>
			<div>
				<label class="label" for="cdec">#</label>
				<input class="input" id="cdec" name="decimals" type="number" min="0" max="4" value="1" />
			</div>
			<div class="col-span-3"><button class="btn">{m.add()}</button></div>
		</form>
	{/if}
</section>
