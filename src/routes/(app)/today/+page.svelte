<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { taskErrorText } from '../../../lib/task-errors';
	import Icon from '../../../lib/components/Icon.svelte';
	import RescheduleMenu from '../../../lib/components/RescheduleMenu.svelte';
	import EstimateMenu from '../../../lib/components/EstimateMenu.svelte';
	import DayCounters from '../../../lib/components/DayCounters.svelte';
	import WeatherCard from '../../../lib/components/WeatherCard.svelte';
	import { alertDot, alertText } from '../../../lib/alert-text';
	import { fmtDayMonth, fmtDuration, fmtWeekday } from '../../../lib/format';
	import { metricName } from '../../../lib/metric-labels';
	import type { Reminder } from '../../../lib/core/reminders';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const prioEdge = {
		4: 'border-l-red-500',
		3: 'border-l-amber-500',
		2: 'border-l-blue-500',
		1: 'border-l-transparent'
	};

	function reminder(r: Reminder): { text: string; href: string; action: string } {
		switch (r.kind) {
			case 'review_due':
				return { text: m.review_due_banner(), href: '/review', action: m.review_open() };
			case 'metric_stale': {
				const metric = metricName(r.metric);
				return {
					text:
						r.days === null
							? m.reminder_metric_none({ metric })
							: m.reminder_metric_stale({ metric, days: r.days }),
					href: `/metrics/${r.metric.id}`,
					action: m.reminder_measure()
				};
			}
			case 'sync_auth':
			case 'sync_failing':
				return {
					text:
						r.kind === 'sync_auth'
							? m.reminder_sync_auth({ label: r.label })
							: m.reminder_sync_failing({ label: r.label }),
					href: '/integrations',
					action: m.reminder_fix()
				};
		}
	}
	const nothingToDo = $derived(data.reminders.length === 0 && data.alerts.length === 0);
</script>

<div class="mb-5 flex items-end justify-between gap-3">
	<div>
		<div class="muted first-letter:uppercase">
			{fmtWeekday(data.today, 'long')}, {fmtDayMonth(data.today)}
		</div>
		<h1 class="page-title">{m.nav_today()}</h1>
	</div>
	{#if data.weatherPlace === null}
		<a class="link-quiet" href="/settings#weather">{m.weather_setup()}</a>
	{/if}
</div>

<div class="mb-6 grid items-start gap-4 lg:grid-cols-5">
	{#if data.weather}
		<div class="lg:col-span-2">
			<WeatherCard forecast={data.weather} place={data.weatherPlace} />
		</div>
	{/if}
	<div class={data.weather ? 'lg:col-span-3' : 'lg:col-span-5'}>
		<DayCounters
			counters={data.counters}
			today={data.today}
			invalid={!!form && 'counterInvalid' in form}
		/>
	</div>
</div>

{#if data.focus.length}
	<section class="card mb-4 border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40">
		<h2 class="mb-2 font-semibold">{m.today_focus()}</h2>
		<ul class="flex flex-col gap-1.5">
			{#each data.focus as f (f.goalId)}
				<li class="text-sm">
					<a class="font-medium hover:underline" href={`/goals/${f.goalId}`}>{f.goalTitle}</a>
					<span class="whitespace-pre-wrap"> — {f.focus}</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<div class="grid gap-4 lg:grid-cols-5">
	<section class="flex flex-col gap-3 lg:col-span-3">
		{#if form && 'taskError' in form}
			<p class="error-text">{taskErrorText(form.taskError)}</p>
		{/if}
		{#if data.habits.length}
			<div>
				<h2 class="section-title mb-2">{m.today_habits()}</h2>
				<ul class="card divide-y divide-neutral-100 py-1 dark:divide-neutral-800">
					{#each data.habits as h (h.goalId)}
						<li class="flex items-center gap-2.5 py-2.5">
							<form method="POST" action="?/habit" use:enhance>
								<input type="hidden" name="goalId" value={h.goalId} />
								<input type="hidden" name="day" value={data.today} />
								<input type="hidden" name="done" value={h.doneToday ? '0' : '1'} />
								<button
									class="check {h.doneToday
										? 'border-emerald-500 bg-emerald-500 text-white hover:bg-emerald-600 hover:text-white dark:border-emerald-600 dark:bg-emerald-600'
										: ''}"
									aria-pressed={h.doneToday}
									title={m.habit_done_today()}
									aria-label={m.habit_done_today()}><Icon name="check" class="size-3.5" /></button
								>
							</form>
							<a class="min-w-0 flex-1 break-words hover:underline" href={`/goals/${h.goalId}`}
								>{h.title}</a
							>
							<span class="muted shrink-0 text-xs tabular-nums">
								{m.habit_week({ done: h.done, target: h.target })} · {m.habit_streak({
									n: h.streak
								})}
							</span>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
		{#each [{ title: m.col_overdue(), list: data.overdue, late: true }, { title: m.today_due(), list: data.dueToday, late: false }] as group (group.title)}
			{#if group.list.length || !group.late}
				<div>
					<h2 class="section-title mb-2 flex items-center gap-2">
						{group.title}
						<span
							class="badge {group.late && group.list.length ? 'badge-bad' : 'badge-idle'} text-xs"
							>{group.list.length}</span
						>
						{#if !group.late && (data.todayLoad.minutes > 0 || data.todayLoad.capacity !== null)}
							{@const l = data.todayLoad}
							<span
								class="ml-auto text-sm font-normal tabular-nums {l.over
									? 'font-medium text-red-600 dark:text-red-400'
									: 'muted'}"
								title={l.unestimated ? m.capacity_unestimated({ n: l.unestimated }) : undefined}
								>{fmtDuration(l.minutes)}{l.capacity !== null
									? ` / ${fmtDuration(l.capacity)}`
									: ''}{l.unestimated ? ' +?' : ''}</span
							>
						{/if}
					</h2>
					{#if group.list.length === 0}
						<p class="muted card">
							{m.today_none()}
							{#if data.doneToday}<span class="ml-1">{m.today_done({ n: data.doneToday })}</span
								>{/if}
						</p>
					{:else}
						<ul class="card divide-y divide-neutral-100 py-1 dark:divide-neutral-800">
							{#each group.list as t (t.id)}
								<li
									class="flex items-center gap-2.5 border-l-[3px] py-2.5 pl-2 {prioEdge[
										t.priority
									]}"
								>
									{#if t.canComplete}
										<form method="POST" action="?/complete" use:enhance>
											<input type="hidden" name="id" value={t.id} />
											<button class="check" title={m.task_complete()} aria-label={m.task_complete()}
												><Icon name="check" class="size-3.5" /></button
											>
										</form>
									{/if}
									<div class="min-w-0 flex-1">
										<div class="break-words">
											{#if t.url}<a
													class="hover:underline"
													href={t.url}
													target="_blank"
													rel="noopener noreferrer">{t.title}</a
												>{:else}{t.title}{/if}
										</div>
										<div class="muted truncate text-xs">
											{#each t.goals as g, i (g.id)}{i ? ', ' : ''}<a
													class="hover:underline"
													href={`/goals/${g.id}`}>{g.title}</a
												>{/each}{t.phaseTitle ? ` · ${t.phaseTitle}` : ''}
											{#if group.late && t.dueDate}· {fmtDayMonth(t.dueDate)}{/if}
										</div>
									</div>
									{#if t.canEstimate}
										<EstimateMenu taskId={t.id} action="?/estimate" current={t.durationMin} />
									{/if}
									{#if t.canReschedule}
										<RescheduleMenu
											taskId={t.id}
											action="?/reschedule"
											today={data.today}
											weekStart={data.weekStart}
											current={t.dueDate}
										/>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{/if}
		{/each}
		{#if data.doneToday && (data.overdue.length || data.dueToday.length)}
			<p class="muted">{m.today_done({ n: data.doneToday })}</p>
		{/if}
	</section>

	<section class="flex flex-col gap-3 lg:col-span-2">
		<h2 class="section-title flex items-center gap-2">
			<Icon name="bell" class="size-4.5" />{m.today_reminders()}
		</h2>
		{#if nothingToDo}
			<p class="muted card">{m.today_all_clear()}</p>
		{/if}
		{#if data.reminders.length}
			<ul class="card divide-y divide-neutral-100 py-1 dark:divide-neutral-800">
				{#each data.reminders as r, i (i)}
					{@const v = reminder(r)}
					<li class="flex items-center justify-between gap-3 py-2.5 text-sm">
						<span>{v.text}</span>
						<a
							class="link-quiet shrink-0 font-medium text-blue-700 dark:text-blue-300"
							href={v.href}>{v.action}</a
						>
					</li>
				{/each}
			</ul>
		{/if}
		{#if data.alerts.length}
			<div class="card">
				<h3 class="mb-1 font-medium">{m.alerts_title()}</h3>
				<ul class="divide-y divide-neutral-100 dark:divide-neutral-800">
					{#each data.alerts as a, i (i)}
						<li>
							<a class="group flex items-baseline gap-2.5 py-2 text-sm" href={`/goals/${a.goalId}`}>
								<span class="size-2 shrink-0 translate-y-[-1px] rounded-full {alertDot[a.severity]}"
								></span>
								<span>
									<span class="font-medium group-hover:underline">{a.goalTitle}</span>
									<span class="muted">{alertText(a)}</span>
								</span>
							</a>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</section>
</div>
