<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import MetricChart from '../../../../lib/components/MetricChart.svelte';
	import { fmtDate, fmtDateTime, fmtNumber } from '../../../../lib/format';
	import { metricName } from '../../../../lib/metric-labels';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const s = $derived(data.summary);
	const g = $derived(s.goal);

	const phaseLabel = $derived({
		done: m.phase_status_done(),
		late: m.phase_status_late(),
		at_risk: m.phase_status_at_risk(),
		on_track: m.phase_status_on_track(),
		upcoming: m.phase_status_upcoming()
	});
	const phaseBadge = {
		done: 'badge-ok',
		late: 'badge-bad',
		at_risk: 'badge-warn',
		on_track: 'badge-ok',
		upcoming: 'badge-idle'
	} as const;

	// Metrics sharing a group (blood pressure) are drawn on one chart.
	const chartGroups = $derived.by(() => {
		const byGroup = new Map<string, typeof s.metrics>();
		for (const mt of s.metrics) {
			const key = mt.metric.groupId ?? mt.metric.id;
			byGroup.set(key, [...(byGroup.get(key) ?? []), mt]);
		}
		return [...byGroup.values()];
	});
</script>

<div class="mb-4 flex flex-wrap items-start justify-between gap-2">
	<div>
		<a class="muted hover:underline" href="/">← {m.back()}</a>
		<h1 class="text-2xl font-semibold">{g.title}</h1>
		{#if g.description}<p class="mt-1">{g.description}</p>{/if}
		{#if g.why}<p class="muted mt-1 italic">{g.why}</p>{/if}
	</div>
	<form method="POST" action="?/status" use:enhance class="flex gap-2">
		{#if g.status === 'active'}
			<button class="btn-ghost" name="status" value="completed">{m.goal_complete()}</button>
			<button class="btn-ghost" name="status" value="abandoned">{m.goal_abandon()}</button>
		{:else}
			<button class="btn-ghost" name="status" value="active">{m.goal_reactivate()}</button>
		{/if}
	</form>
</div>

{#if g.type === 'metric'}
	<section class="mb-6 flex flex-col gap-4">
		<h2 class="text-lg font-semibold">{m.metrics_section()}</h2>
		{#if s.metrics.length === 0}<p class="muted">{m.no_metrics_linked()}</p>{/if}

		{#each chartGroups as group (group[0].goalMetricId)}
			<div class="card">
				{#each group as mt (mt.goalMetricId)}
					<div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
						<div class="font-medium">{metricName(mt.metric)}</div>
						<div class="flex items-center gap-3 text-sm tabular-nums">
							<span>
								{mt.current === null ? '–' : fmtNumber(mt.current, mt.metric.decimals)} → {fmtNumber(
									mt.target,
									mt.metric.decimals
								)}
								{mt.metric.unit}
							</span>
							<span class="muted">{Math.round(mt.progress * 100)}%</span>
							<form method="POST" action="?/unlink" use:enhance>
								<input type="hidden" name="id" value={mt.goalMetricId} />
								<button class="muted hover:underline">{m.unlink()}</button>
							</form>
						</div>
					</div>
					{#if mt.reached}
						<p class="muted">{m.eta_reached()}</p>
					{:else if mt.etaIso}
						<p class="muted">{m.eta_text({ date: fmtDate(mt.etaIso) })}</p>
					{:else if mt.trendAway}
						<p class="muted">{m.trend_away()}</p>
					{:else if !mt.hasTrend}
						<p class="muted">{m.trend_need_data()}</p>
					{/if}
				{/each}

				{#if group.some((x) => x.points.length)}
					<div class="mt-3">
						<MetricChart
							series={group.map((x) => ({ name: metricName(x.metric), points: x.points }))}
							target={group.length === 1 ? group[0].target : null}
							direction={group[0].direction}
						/>
					</div>
				{/if}
				<a class="muted mt-2 inline-block underline" href={`/metrics/${group[0].metric.id}`}
					>{m.entries_title()}</a
				>
			</div>
		{/each}

		{#if data.linkable.length}
			<form method="POST" action="?/link" use:enhance class="card grid gap-3 sm:grid-cols-6">
				<div class="sm:col-span-2">
					<label class="label" for="metricId">{m.link_metric()}</label>
					<select class="input" id="metricId" name="metricId" required>
						{#each data.linkable as l (l.id)}
							<option value={l.id}>{metricName(l)} ({l.unit})</option>
						{/each}
					</select>
				</div>
				<div>
					<label class="label" for="startValue">{m.start_value()}</label>
					<input class="input" id="startValue" name="startValue" inputmode="decimal" required />
				</div>
				<div>
					<label class="label" for="targetValue">{m.target_value()}</label>
					<input class="input" id="targetValue" name="targetValue" inputmode="decimal" required />
				</div>
				<div>
					<label class="label" for="direction">{m.direction()}</label>
					<select class="input" id="direction" name="direction">
						<option value="down">{m.direction_down()}</option>
						<option value="up">{m.direction_up()}</option>
					</select>
				</div>
				<div>
					<label class="label" for="ltd">{m.goal_target_date()}</label>
					<input class="input" id="ltd" name="targetDate" type="date" value={g.targetDate ?? ''} />
				</div>
				<div class="sm:col-span-6"><button class="btn">{m.add()}</button></div>
			</form>
		{/if}
	</section>
{/if}

{#if g.type === 'project'}
	<section class="mb-6 flex flex-col gap-3">
		<h2 class="text-lg font-semibold">{m.phases_section()}</h2>
		{#each s.phases as p (p.id)}
			<div class="card flex flex-wrap items-center justify-between gap-2">
				<div>
					<div class="font-medium {p.done ? 'line-through opacity-60' : ''}">{p.title}</div>
					<div class="muted">{m.next_deadline({ date: fmtDate(p.dueDate) })}</div>
				</div>
				<div class="flex items-center gap-2">
					<span class="badge {phaseBadge[p.status]}">{phaseLabel[p.status]}</span>
					<form method="POST" action="?/phaseToggle" use:enhance>
						<input type="hidden" name="id" value={p.id} />
						<input type="hidden" name="done" value={p.done ? '0' : '1'} />
						<button class="btn-ghost">{p.done ? m.mark_undone() : m.mark_done()}</button>
					</form>
					<form method="POST" action="?/phaseDelete" use:enhance>
						<input type="hidden" name="id" value={p.id} />
						<button class="muted hover:underline">{m.delete()}</button>
					</form>
				</div>
			</div>
		{/each}
		<form method="POST" action="?/phase" use:enhance class="card grid gap-3 sm:grid-cols-4">
			<div class="sm:col-span-2">
				<label class="label" for="ptitle">{m.phase_title()}</label>
				<input class="input" id="ptitle" name="title" required />
			</div>
			<div>
				<label class="label" for="pstart">{m.phase_start()}</label>
				<input class="input" id="pstart" name="startDate" type="date" />
			</div>
			<div>
				<label class="label" for="pdue">{m.phase_due()}</label>
				<input class="input" id="pdue" name="dueDate" type="date" required />
			</div>
			<div class="sm:col-span-4"><button class="btn">{m.add()}</button></div>
		</form>
	</section>
{/if}

{#if g.type === 'area'}
	<p class="muted mb-6">{m.area_tasks_later()}</p>
{/if}

<section class="mb-6 flex flex-col gap-3">
	<h2 class="text-lg font-semibold">{m.notes_section()}</h2>
	<form method="POST" action="?/note" use:enhance class="flex gap-2">
		<input class="input" name="body" required />
		<button class="btn shrink-0">{m.add_note()}</button>
	</form>
	{#each data.notes as n (n.id)}
		<div class="card">
			<div class="whitespace-pre-wrap">{n.body}</div>
			<div class="muted mt-1">{fmtDateTime(n.createdAt, data.user.timezone)}</div>
		</div>
	{/each}
</section>

<form
	method="POST"
	action="?/delete"
	use:enhance={({ cancel }) => {
		if (!confirm(m.confirm_delete())) cancel();
	}}
>
	<button class="btn-danger">{m.delete()}</button>
</form>
