<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate } from '../../../lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const groups = $derived([
		{ title: m.archive_completed(), items: data.completed },
		{ title: m.archive_abandoned(), items: data.abandoned }
	]);
</script>

<h1 class="mb-4 text-2xl font-semibold">{m.archive_title()}</h1>

{#if data.completed.length + data.abandoned.length === 0}
	<p class="muted">{m.archive_empty()}</p>
{/if}

{#each groups as g (g.title)}
	{#if g.items.length}
		<h2 class="mt-4 mb-2 font-semibold">{g.title}</h2>
		<ul class="divide-y divide-neutral-200 dark:divide-neutral-800">
			{#each g.items as it (it.id)}
				<li class="flex items-center justify-between py-2">
					<a class="hover:underline" href={`/goals/${it.id}`}>{it.title}</a>
					{#if it.closedAt}<span class="muted">{fmtDate(it.closedAt)}</span>{/if}
				</li>
			{/each}
		</ul>
	{/if}
{/each}
