<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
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
	import { capacityOf, loadOf, weekLoad, type Capacity, type Load } from '../core/capacity';
	import Icon from './Icon.svelte';
	import EstimateMenu from './EstimateMenu.svelte';
	import RescheduleMenu from './RescheduleMenu.svelte';
	import { taskErrorText } from '../task-errors';
	import { fmtDayMonth, fmtDayNumber, fmtDuration, fmtMonthYear, fmtWeekday } from '../format';

	let {
		tasks,
		today,
		weekStart,
		showGoals = false,
		completeAction = '',
		rescheduleAction = '',
		estimateAction = '',
		capacity = { weekdayMin: null, weekendMin: null }
	}: {
		tasks: BoardTask[];
		today: string;
		weekStart: 0 | 1;
		showGoals?: boolean;
		/** Form action that completes a task (omit for a read-only board). */
		completeAction?: string;
		/** Form action that moves a task (`id`, `dueDate`); enables the menu and drag & drop. */
		rescheduleAction?: string;
		/** Form action that sets an estimate (`id`, `minutes`). */
		estimateAction?: string;
		/** Minutes per day the user has for tasks. */
		capacity?: Capacity;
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
	const dayLoad = (d: string) => loadOf(board.byDay[d], capacityOf(d, capacity));
	const week = $derived(weekLoad(board.byDay, days, today, capacity));
	const canEstimate = (t: BoardTask) => !!estimateAction && t.canEstimate && t.status === 'open';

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

	// Drag & drop: a card dropped on a day (or "No date", '') is moved there through the action.
	let dragId = $state<string | null>(null);
	let over = $state<string | null>(null);
	let moveError = $state<string | null>(null);
	const canMove = (t: BoardTask) => !!rescheduleAction && t.canReschedule && t.status === 'open';

	async function move(id: string, day: string) {
		const task = tasks.find((t) => t.id === id);
		if (!task || (task.dueDate ?? '') === day) return;
		const body = new FormData();
		body.set('id', id);
		body.set('dueDate', day);
		const res = await fetch(rescheduleAction, {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		const result = deserialize(await res.text());
		moveError = result.type === 'failure' ? taskErrorText(result.data?.taskError) : null;
		await invalidateAll();
	}

	function dropzone(day: string) {
		return {
			ondragover: (e: DragEvent) => {
				if (!dragId) return;
				e.preventDefault();
				over = day;
			},
			ondragleave: () => {
				if (over === day) over = null;
			},
			ondrop: (e: DragEvent) => {
				e.preventDefault();
				const id = dragId;
				dragId = over = null;
				if (id) void move(id, day);
			}
		};
	}
	const dropRing = (day: string) =>
		over === day ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-neutral-950' : '';

	function openDay(d: string) {
		anchor = d;
		range = 'week';
	}
</script>

{#snippet card(t: BoardTask)}
	<div
		draggable={canMove(t)}
		ondragstart={(e) => {
			e.dataTransfer?.setData('text/plain', t.id);
			dragId = t.id;
		}}
		ondragend={() => (dragId = over = null)}
		role="listitem"
		class="rounded-lg border {canMove(t)
			? 'cursor-grab active:cursor-grabbing'
			: ''} border-l-[3px] border-neutral-200 bg-white p-2 text-sm shadow-xs dark:border-neutral-800 dark:bg-neutral-900 {prioEdge(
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
			{#if canMove(t)}
				<div class="ml-auto shrink-0">
					<RescheduleMenu
						taskId={t.id}
						action={rescheduleAction}
						{today}
						{weekStart}
						current={t.dueDate}
					/>
				</div>
			{/if}
		</div>
		{#if showGoals && t.goals.length}
			<div class="muted mt-1 text-xs">{t.goals.map((g) => g.title).join(', ')}</div>
		{/if}
		{#if t.phaseTitle}<div class="muted text-xs">{t.phaseTitle}</div>{/if}
		{#if canEstimate(t)}
			<div class="mt-1 -ml-1 flex">
				<EstimateMenu taskId={t.id} action={estimateAction} current={t.durationMin} align="left" />
			</div>
		{:else if t.durationMin}
			<div class="muted mt-1 flex items-center gap-1 text-xs">
				<Icon name="clock" class="size-3.5" />{fmtDuration(t.durationMin)}
			</div>
		{/if}
	</div>
{/snippet}

{#snippet loadText(l: Load)}
	{#if l.minutes > 0 || l.capacity !== null}
		<span
			class="text-xs tabular-nums {l.over
				? 'font-medium text-red-600 dark:text-red-400'
				: 'text-neutral-500 dark:text-neutral-400'}"
			title={l.unestimated ? m.capacity_unestimated({ n: l.unestimated }) : undefined}
			>{fmtDuration(l.minutes)}{l.capacity !== null
				? ` / ${fmtDuration(l.capacity)}`
				: ''}{l.unestimated ? ' +?' : ''}</span
		>
	{/if}
{/snippet}

{#snippet dayHeader(d: string)}
	<div class="mb-2">
		<div class="flex items-baseline justify-between">
			<span class="font-medium {d === today ? 'text-blue-600 dark:text-blue-400' : ''}"
				>{fmtWeekday(d)}</span
			>
			<span class="muted">{fmtDayMonth(d)}</span>
		</div>
		{#if d >= today}{@render loadText(dayLoad(d))}{/if}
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

<div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
	<span class="flex flex-wrap items-baseline gap-x-3">
		<span class="font-semibold tracking-tight">{title}</span>
		{#if !monthMode && week && (week.minutes > 0 || week.capacity !== null)}
			<span class="text-sm {week.over ? 'text-red-600 dark:text-red-400' : 'muted'}">
				{m.capacity_week()}: {@render loadText(week)}
			</span>
		{/if}
	</span>
	{#if !monthMode && tasks.some(canMove)}
		<span class="muted hidden text-xs md:inline">{m.board_drag_hint()}</span>
	{/if}
</div>

{#if tasks.length === 0}
	<p class="muted">{m.board_empty()}</p>
{/if}
{#if moveError}<p class="error-text mb-2">{moveError}</p>{/if}

{#if mode === 'kanban'}
	<div class="flex gap-3 overflow-x-auto pb-3">
		{#if board.overdue.length}
			<section class="w-64 shrink-0 rounded-xl bg-red-50 p-2 dark:bg-red-950/30">
				<div
					class="mb-2 flex items-baseline justify-between font-medium text-red-700 dark:text-red-400"
				>
					{m.col_overdue()}
					<span class="flex items-baseline gap-2 text-sm tabular-nums">
						{@render loadText(loadOf(board.overdue, null))}
						{board.overdue.length}
					</span>
				</div>
				<div class="flex flex-col gap-2">
					{#each board.overdue as t (t.id)}{@render card(t)}{/each}
				</div>
			</section>
		{/if}
		{#each days as d (d)}
			<section
				{...dropzone(d)}
				class="w-64 shrink-0 rounded-xl p-2 {d === today
					? 'bg-blue-50 ring-1 ring-blue-200 dark:bg-blue-950/30 dark:ring-blue-900'
					: 'bg-neutral-200/50 dark:bg-neutral-900/60'} {dropRing(d)}"
			>
				{@render dayHeader(d)}
				<div class="flex flex-col gap-2">
					{#each board.byDay[d] as t (t.id)}{@render card(t)}{/each}
				</div>
			</section>
		{/each}
		<section
			{...dropzone('')}
			class="w-64 shrink-0 rounded-xl bg-neutral-200/50 p-2 dark:bg-neutral-900/60 {dropRing('')}"
		>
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
				{...dropzone(d)}
				class="grid gap-2 rounded-xl border p-2 sm:grid-cols-[8rem_1fr] {d === today
					? 'border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/30'
					: 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900/60'} {dropRing(
					d
				)}"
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
