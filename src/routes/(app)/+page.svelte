<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import GoalCard from '../../lib/components/GoalCard.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<div class="mb-4 flex items-center justify-between">
	<h1 class="text-2xl font-semibold">{m.dashboard_title()}</h1>
	<a class="btn" href="/goals/new">{m.goal_new()}</a>
</div>

{#if data.cards.length === 0}
	<p class="muted">{m.dashboard_empty()}</p>
{:else}
	<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
		{#each data.cards as s (s.goal.id)}<GoalCard {s} />{/each}
	</div>
{/if}
