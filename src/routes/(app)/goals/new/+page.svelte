<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import GoalFields from '../../../../lib/components/GoalFields.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	let type = $state(form?.values?.type ?? 'metric');

	const types = $derived([
		{ id: 'metric', label: m.type_metric(), hint: m.type_metric_hint() },
		{ id: 'project', label: m.type_project(), hint: m.type_project_hint() },
		{ id: 'habit', label: m.type_habit(), hint: m.type_habit_hint() },
		{ id: 'area', label: m.type_area(), hint: m.type_area_hint() }
	]);
</script>

<h1 class="page-title mb-4">{m.goal_new()}</h1>

<form method="POST" class="card flex max-w-xl flex-col gap-4">
	<fieldset class="grid gap-2 sm:grid-cols-2">
		<legend class="label">{m.goal_type()}</legend>
		{#each types as t (t.id)}
			<label
				class="cursor-pointer rounded-lg border p-3 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-500 {type ===
				t.id
					? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500 dark:bg-blue-950/40'
					: 'border-neutral-300 hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-600'}"
			>
				<input class="sr-only" type="radio" name="type" value={t.id} bind:group={type} />
				<div class="font-medium">{t.label}</div>
				<div class="muted">{t.hint}</div>
			</label>
		{/each}
	</fieldset>

	<GoalFields
		values={form?.values}
		areas={data.areas}
		showDates={type !== 'area'}
		showTarget={type === 'habit'}
	/>

	<div class="flex gap-2">
		<button class="btn" type="submit">{m.save()}</button>
		<a class="btn-ghost" href="/">{m.cancel()}</a>
	</div>
</form>
