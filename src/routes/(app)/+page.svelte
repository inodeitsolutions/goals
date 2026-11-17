<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from '../../lib/components/Icon.svelte';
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
	// Goals grouped by life area in dashboard order; ungrouped goals come last under "Other".
	const groups = $derived.by(() => {
		const byArea = new Map<string | null, typeof data.cards>();
		for (const c of data.cards) byArea.set(c.goal.area, [...(byArea.get(c.goal.area) ?? []), c]);
		const named = [...byArea].filter(([a]) => a !== null);
		const rest = byArea.get(null);
		return [...named, ...(rest ? [[null, rest] as const] : [])];
	});
	const grouped = $derived(groups.length > 1 || groups[0]?.[0] != null);
	let reorder = $state(false);
	const dot = { high: 'bg-red-500', medium: 'bg-amber-500', low: 'bg-neutral-400' } as const;
</script>

<div class="mb-5 flex items-center justify-between gap-2">
	<h1 class="page-title">{m.dashboard_title()}</h1>
	<a class="btn" href="/goals/new"><Icon name="plus" class="size-4" />{m.goal_new()}</a>
</div>

{#if data.reviewDue}
	<a
		href="/review"
		class="card card-link mb-4 flex items-center justify-between gap-3 border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40"
	>
		<span class="flex items-center gap-2.5">
			<Icon name="review" class="size-5 text-blue-600 dark:text-blue-400" />
			{m.review_due_banner()}
		</span>
		<span class="flex shrink-0 items-center font-medium text-blue-700 dark:text-blue-300">
			{m.review_open()}<Icon name="right" class="size-4" />
		</span>
	</a>
{/if}

{#if data.alerts.length}
	<section class="card mb-4">
		<h2 class="mb-1 font-semibold">{m.alerts_title()}</h2>
		<ul class="divide-y divide-neutral-100 dark:divide-neutral-800">
			{#each data.alerts as a, i (i)}
				<li>
					<a class="group flex items-baseline gap-2.5 py-2 text-sm" href={`/goals/${a.goalId}`}>
						<span class="size-2 shrink-0 translate-y-[-1px] rounded-full {dot[a.severity]}"></span>
						<span class="font-medium group-hover:underline">{a.goalTitle}</span>
						<span class="muted">{alertText(a)}</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if data.cards.length === 0}
	<div class="card flex flex-col items-center gap-3 py-12 text-center">
		<img src="/icon.svg" alt="" class="size-12 rounded-xl opacity-80" />
		<p class="muted">{m.dashboard_empty()}</p>
		<a class="btn" href="/goals/new"><Icon name="plus" class="size-4" />{m.goal_new()}</a>
	</div>
{:else}
	{#if data.cards.length > 1}
		<div class="mb-3 flex justify-end">
			<button type="button" class="link-quiet" onclick={() => (reorder = !reorder)}>
				{reorder ? m.reorder_done() : m.reorder()}
			</button>
		</div>
	{/if}
	{#each groups as [area, cards] (area)}
		<section class="mb-6">
			{#if grouped}<h2 class="section-title mb-2">{area ?? m.area_other()}</h2>{/if}
			<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{#each cards as s, i (s.goal.id)}
					<div class="flex flex-col gap-1">
						<GoalCard {s} />
						{#if reorder}
							<form method="POST" action="?/move" use:enhance class="flex justify-center gap-2">
								<input type="hidden" name="id" value={s.goal.id} />
								<button
									class="btn-ghost px-2 py-1"
									name="dir"
									value="up"
									disabled={i === 0}
									aria-label={m.move_up()}
									title={m.move_up()}><Icon name="left" class="size-4 rotate-90" /></button
								>
								<button
									class="btn-ghost px-2 py-1"
									name="dir"
									value="down"
									disabled={i === cards.length - 1}
									aria-label={m.move_down()}
									title={m.move_down()}><Icon name="right" class="size-4 rotate-90" /></button
								>
							</form>
						{/if}
					</div>
				{/each}
			</div>
		</section>
	{/each}
{/if}
