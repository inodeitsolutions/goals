<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import GoalFields from '../../../../../lib/components/GoalFields.svelte';
	import Icon from '../../../../../lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const g = $derived(data.goal);
</script>

<a class="link-quiet mb-2 inline-flex items-center gap-0.5" href={`/goals/${g.id}`}>
	<Icon name="left" class="size-4" />{m.back()}
</a>
<h1 class="page-title mb-4">{m.goal_edit()}</h1>

<form method="POST" class="card flex max-w-xl flex-col gap-4">
	{#if form?.invalid}<p class="error-text">{m.form_invalid()}</p>{/if}
	<GoalFields
		values={form?.values ?? g}
		areas={data.areas}
		showDates={g.type !== 'area'}
		showTarget={g.type === 'habit'}
	/>
	<div class="flex gap-2">
		<button class="btn" type="submit">{m.save()}</button>
		<a class="btn-ghost" href={`/goals/${g.id}`}>{m.cancel()}</a>
	</div>
</form>
