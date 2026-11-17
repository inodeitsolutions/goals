<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import {
		addDays,
		addMonths,
		groupByDay,
		indexByDay,
		monthGrid,
		sameMonth,
		weekDays,
		type BoardTask
	} from '../core/calendar';
	import Icon from './Icon.svelte';
	import { fmtDayMonth, fmtDayNumber, fmtMonthYear, fmtWeekday } from '../format';

	let {
		tasks,
		today,
		weekStart,
		showGoals = false,
		completeAction = ''
	}: {
		tasks: BoardTask[];
		today: string;
		weekStart: 0 | 1;
		showGoals?: boolean;
		/** Form action that completes a task (omit for a read-only board). */
		completeAction?: string;
	} = $props();

	let mode = $state<'kanban' | 'calendar'>('kanban');
	let range = $state<'week' | 'month'>('week');
	// svelte-ignore state_referenced_locally
	let anchor = $state(today);

	const days = $derived(weekDays(anchor, weekStart));
	const board = $derived(groupByDay(tasks, days, today));
	const grid = $derived(monthGrid(anchor, weekStart));
	const index = $derived(indexByDay(tasks));
	const monthMode = $derived(mode === 'calendar' && range === 'month');

	const title = $derived(
		monthMode ? fmtMonthYear(anchor) : `${fmtDayMonth(days[0])} – ${fmtDayMonth(days[6])}`
	);

	const step = (dir: 1 | -1) =>
		(anchor = monthMode ? addMonths(anchor, dir) : addDays(anchor, dir * 7));
	const prio = (p: number) => `P${5 - p}`; // Todoist shows 4 (highest) as p1
	const prioClass = (p: number) =>
		p === 4 ? 'badge-bad' : p === 3 ? 'badge-warn' : p === 2 ? 'badge-ok' : 'badge-idle';
	// Left edge of a card in the priority colour, so urgent work stands out in a full column.
	const prioEdge = (t: BoardTask) =>
		t.status === 'completed' || t.priority < 2
			? 'border-l-neutral-300 dark:border-l-neutral-700'
			: t.priority === 4
				? 'border-l-red-500'
				: t.priority === 3
					? 'border-l-amber-500'
					: 'border-l-emerald-500';

	function openDay(d: string) {
		anchor = d;
		range = 'week';
	}
</script>

{#snippet card(t: BoardTask)}
	<div
		class="rounded-lg border border-l-[3px] border-neutral-200 bg-white p-2 text-sm shadow-xs dark:border-neutral-800 dark:bg-neutral-900 {prioEdge(
			t
		)} {t.status === 'completed' ? 'opacity-60' : ''}"
	>
		<div class="flex items-start gap-1.5">
			{#if completeAction && t.canComplete && t.status === 'open'}
				<form method="POST" action={completeAction} use:enhance class="shrink-0">
					<input type="hidden" name="id" value={t.id} />
					<button class="check size-5" title={m.task_complete()} aria-label={m.task_complete()}
						><Icon name="check" class="size-3" /></button
					>
				</form>
			{/if}
			{#if t.priority >= 2 && t.status === 'open'}
				<span class="badge {prioClass(t.priority)} shrink-0">{prio(t.priority)}</span>
			{/if}
			{#if t.url}
				<a
					class="break-words hover:underline {t.status === 'completed' ? 'line-through' : ''}"
					href={t.url}
					target="_blank"
					rel="noopener noreferrer">{t.title}</a
				>
			{:else}
				<span class={t.status === 'completed' ? 'line-through' : ''}>{t.title}</span>
			{/if}
		</div>
		{#if showGoals && t.goals.length}
			<div class="muted mt-1 text-xs">{t.goals.map((g) => g.title).join(', ')}</div>
		{/if}
		{#if t.phaseTitle}<div class="muted text-xs">{t.phaseTitle}</div>{/if}
	</div>
{/snippet}

{#snippet dayHeader(d: string)}
	<div class="mb-2 flex items-baseline justify-between">
		<span class="font-medium {d === today ? 'text-blue-600 dark:text-blue-400' : ''}"
			>{fmtWeekday(d)}</span
		>
		<span class="muted">{fmtDayMonth(d)}</span>
	</div>
{/snippet}

<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
	<div class="seg">
		<button
			type="button"
			class="seg-item {mode === 'kanban' ? 'seg-on' : ''}"
			aria-pressed={mode === 'kanban'}
			onclick={() => (mode = 'kanban')}>{m.view_kanban()}</button
		>
		<button
			type="button"
			class="seg-item {mode === 'calendar' ? 'seg-on' : ''}"
			aria-pressed={mode === 'calendar'}
			onclick={() => (mode = 'calendar')}>{m.view_calendar()}</button
		>
	</div>

	{#if mode === 'calendar'}
		<div class="seg">
			<button
				type="button"
				class="seg-item {range === 'week' ? 'seg-on' : ''}"
				aria-pressed={range === 'week'}
				onclick={() => (range = 'week')}>{m.range_week()}</button
			>
			<button
				type="button"
				class="seg-item {range === 'month' ? 'seg-on' : ''}"
				aria-pressed={range === 'month'}
				onclick={() => (range = 'month')}>{m.range_month()}</button
			>
		</div>
	{/if}

	<div class="flex items-center gap-1">
		<button type="button" class="btn-ghost px-2" onclick={() => step(-1)} aria-label={m.nav_prev()}
			><Icon name="left" class="size-4" /></button
		>
		<button type="button" class="btn-ghost" onclick={() => (anchor = today)}>{m.nav_today()}</button
		>
		<button type="button" class="btn-ghost px-2" onclick={() => step(1)} aria-label={m.nav_next()}
			><Icon name="right" class="size-4" /></button
		>
	</div>
</div>

<div class="mb-3 font-semibold tracking-tight">{title}</div>

{#if tasks.length === 0}
	<p class="muted">{m.board_empty()}</p>
{/if}

{#if mode === 'kanban'}
	<div class="flex gap-3 overflow-x-auto pb-3">
		{#if board.overdue.length}
			<section class="w-64 shrink-0 rounded-xl bg-red-50 p-2 dark:bg-red-950/30">
				<div
					class="mb-2 flex items-baseline justify-between font-medium text-red-700 dark:text-red-400"
				>
					{m.col_overdue()}
					<span class="text-sm tabular-nums">{board.overdue.length}</span>
				</div>
				<div class="flex flex-col gap-2">
					{#each board.overdue as t (t.id)}{@render card(t)}{/each}
				</div>
			</section>
		{/if}
		{#each days as d (d)}
			<section
				class="w-64 shrink-0 rounded-xl p-2 {d === today
					? 'bg-blue-50 ring-1 ring-blue-200 dark:bg-blue-950/30 dark:ring-blue-900'
					: 'bg-neutral-200/50 dark:bg-neutral-900/60'}"
			>
				{@render dayHeader(d)}
				<div class="flex flex-col gap-2">
					{#each board.byDay[d] as t (t.id)}{@render card(t)}{/each}
				</div>
			</section>
		{/each}
		<section class="w-64 shrink-0 rounded-xl bg-neutral-200/50 p-2 dark:bg-neutral-900/60">
			<div class="mb-2 flex items-baseline justify-between font-medium">
				{m.col_no_date()}
				<span class="muted tabular-nums">{board.noDate.length}</span>
			</div>
			<div class="flex flex-col gap-2">
				{#each board.noDate as t (t.id)}{@render card(t)}{/each}
			</div>
		</section>
	</div>
{:else if range === 'week'}
	<div class="flex flex-col gap-2">
		{#each days as d (d)}
			<section
				class="grid gap-2 rounded-xl border p-2 sm:grid-cols-[8rem_1fr] {d === today
					? 'border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/30'
					: 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900/60'}"
			>
				<div>{@render dayHeader(d)}</div>
				<div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
					{#each board.byDay[d] as t (t.id)}{@render card(t)}{/each}
				</div>
			</section>
		{/each}
	</div>
{:else}
	<div
		class="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-neutral-200 bg-neutral-200 dark:border-neutral-800 dark:bg-neutral-800"
	>
		{#each grid[0] as d (d)}
			<div class="bg-neutral-100 p-1 text-center text-xs font-medium dark:bg-neutral-900">
				{fmtWeekday(d)}
			</div>
		{/each}
		{#each grid.flat() as d (d)}
			{@const items = index.get(d) ?? []}
			<button
				type="button"
				onclick={() => openDay(d)}
				class="flex min-h-20 flex-col gap-0.5 bg-white p-1 text-left align-top hover:bg-neutral-50 sm:min-h-28 dark:bg-neutral-950 dark:hover:bg-neutral-900 {sameMonth(
					d,
					anchor
				)
					? ''
					: 'opacity-40'}"
			>
				<span
					class="text-xs {d === today
						? 'inline-flex size-5 items-center justify-center self-start rounded-full bg-blue-600 text-white'
						: 'muted'}">{fmtDayNumber(d)}</span
				>
				{#each items.slice(0, 3) as t (t.id)}
					<span
						class="truncate rounded bg-neutral-100 px-1 text-xs dark:bg-neutral-800 {t.status ===
						'completed'
							? 'line-through opacity-60'
							: ''}">{t.title}</span
					>
				{/each}
				{#if items.length > 3}<span class="muted text-xs"
						>{m.board_more({ n: items.length - 3 })}</span
					>{/if}
			</button>
		{/each}
	</div>
{/if}
