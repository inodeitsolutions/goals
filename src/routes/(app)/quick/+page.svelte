<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { metricName } from '../../../lib/metric-labels';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let savedKey = $state<string | null>(null);

	// Start from the previous value; the stepper moves by the metric's precision.
	let values = $state<Record<string, string>>({});
	$effect.pre(() => {
		for (const t of data.targets)
			for (const x of t.metrics) values[x.id] ??= x.last === null ? '' : x.last.toFixed(x.decimals);
	});

	function step(id: string, decimals: number, dir: 1 | -1) {
		const unit = decimals > 0 ? 10 ** -decimals : 1;
		const cur = Number(values[id].replace(',', '.')) || 0;
		values[id] = (cur + dir * unit).toFixed(decimals);
	}
</script>

<h1 class="mb-4 text-2xl font-semibold">{m.quick_title()}</h1>

{#if data.targets.length === 0}
	<p class="muted">{m.quick_empty()} <a class="underline" href="/metrics">{m.nav_metrics()}</a></p>
{/if}

<div class="grid max-w-xl gap-4">
	{#each data.targets as t (t.key)}
		<form
			method="POST"
			class="card flex flex-col gap-3"
			use:enhance={() =>
				async ({ update, result }) => {
					await update({ reset: false });
					if (result.type === 'success') {
						savedKey = t.key;
						setTimeout(() => (savedKey = null), 1500);
					}
				}}
		>
			{#if t.group === 'bp'}<div class="font-medium">{m.group_bp()}</div>{/if}
			{#each t.metrics as x (x.id)}
				<div class="flex items-center gap-2">
					<label class="flex-1 {t.group ? 'text-sm' : 'font-medium'}" for={`q_${x.id}`}>
						{metricName(x)} <span class="muted">{x.unit}</span>
					</label>
					<button
						type="button"
						class="btn-ghost h-11 w-11 text-xl"
						onclick={() => step(x.id, x.decimals, -1)}
						aria-label="-">−</button
					>
					<input
						class="input w-24 text-center text-lg tabular-nums"
						id={`q_${x.id}`}
						name={`m_${x.id}`}
						inputmode="decimal"
						bind:value={values[x.id]}
					/>
					<button
						type="button"
						class="btn-ghost h-11 w-11 text-xl"
						onclick={() => step(x.id, x.decimals, 1)}
						aria-label="+">+</button
					>
				</div>
			{/each}
			<button class="btn h-11">{savedKey === t.key ? `✓ ${m.quick_saved()}` : m.save()}</button>
		</form>
	{/each}
</div>
