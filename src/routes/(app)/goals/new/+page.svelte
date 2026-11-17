<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	let type = $state(form?.values?.type ?? 'metric');

	const types = $derived([
		{ id: 'metric', label: m.type_metric(), hint: m.type_metric_hint() },
		{ id: 'project', label: m.type_project(), hint: m.type_project_hint() },
		{ id: 'area', label: m.type_area(), hint: m.type_area_hint() }
	]);
</script>

<h1 class="page-title mb-4">{m.goal_new()}</h1>

<form method="POST" class="card flex max-w-xl flex-col gap-4">
	<fieldset class="grid gap-2 sm:grid-cols-3">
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

	<div>
		<label class="label" for="title">{m.goal_title()}</label>
		<input
			class="input"
			id="title"
			name="title"
			required
			maxlength="255"
			value={form?.values?.title ?? ''}
		/>
	</div>
	<div>
		<label class="label" for="description">{m.goal_description()}</label>
		<textarea class="input" id="description" name="description" rows="2"
			>{form?.values?.description ?? ''}</textarea
		>
	</div>
	<div>
		<label class="label" for="why">{m.goal_why()}</label>
		<textarea class="input" id="why" name="why" rows="2">{form?.values?.why ?? ''}</textarea>
	</div>
	{#if type !== 'area'}
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label class="label" for="startDate">{m.goal_start_date()}</label>
				<input class="input" id="startDate" name="startDate" type="date" />
			</div>
			<div>
				<label class="label" for="targetDate">{m.goal_target_date()}</label>
				<input class="input" id="targetDate" name="targetDate" type="date" />
			</div>
		</div>
	{/if}
	<div>
		<label class="label" for="inactivityDays">{m.goal_inactivity_days()}</label>
		<input
			class="input"
			id="inactivityDays"
			name="inactivityDays"
			type="number"
			min="1"
			max="365"
			value="7"
		/>
	</div>

	<div class="flex gap-2">
		<button class="btn" type="submit">{m.save()}</button>
		<a class="btn-ghost" href="/">{m.cancel()}</a>
	</div>
</form>
