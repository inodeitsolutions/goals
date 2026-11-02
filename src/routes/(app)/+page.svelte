<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import GoalCard from '../../lib/components/GoalCard.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function alertText(a: PageProps['data']['alerts'][number]): string {
		switch (a.kind) {
			case 'phase_late':
				return m.alert_phase_late({ phase: a.detail ?? '', days: a.days ?? 0 });
			case 'phase_at_risk':
				return m.alert_phase_at_risk({ phase: a.detail ?? '' });
			case 'phase_soon':
				return a.days === 0
					? m.alert_phase_today({ phase: a.detail ?? '' })
					: m.alert_phase_soon({ phase: a.detail ?? '', days: a.days ?? 0 });
			case 'metric_behind':
				return m.alert_metric_behind({ metrics: a.detail ?? '' });
			case 'tasks_overdue':
				return m.alert_tasks_overdue({ n: a.count ?? 0 });
			case 'inactive':
				return m.alert_inactive({ days: a.days ?? 0 });
		}
	}
	const dot = { high: 'bg-red-500', medium: 'bg-amber-500', low: 'bg-neutral-400' } as const;
</script>

<div class="mb-4 flex items-center justify-between">
	<h1 class="text-2xl font-semibold">{m.dashboard_title()}</h1>
	<a class="btn" href="/goals/new">{m.goal_new()}</a>
</div>

{#if data.reviewDue}
	<a
		href="/review"
		class="card mb-4 flex items-center justify-between gap-2 border-blue-300 bg-blue-50 hover:border-blue-400 dark:border-blue-900 dark:bg-blue-950/40"
	>
		<span>{m.review_due_banner()}</span>
		<span class="font-medium">{m.review_open()} →</span>
	</a>
{/if}

{#if data.alerts.length}
	<section class="card mb-4">
		<h2 class="mb-2 font-semibold">{m.alerts_title()}</h2>
		<ul class="flex flex-col gap-1.5">
			{#each data.alerts as a, i (i)}
				<li class="flex items-center gap-2 text-sm">
					<span class="size-2 shrink-0 rounded-full {dot[a.severity]}"></span>
					<a class="font-medium hover:underline" href={`/goals/${a.goalId}`}>{a.goalTitle}</a>
					<span class="muted">{alertText(a)}</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if data.cards.length === 0}
	<p class="muted">{m.dashboard_empty()}</p>
{:else}
	<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
		{#each data.cards as s (s.goal.id)}<GoalCard {s} />{/each}
	</div>
{/if}
