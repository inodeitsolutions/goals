<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	// The text fields shared by the new and edit goal forms (the type is chosen separately).
	let {
		values = {},
		areas = [],
		showDates = true,
		showTarget = false
	}: {
		values?: Record<string, unknown>;
		areas?: string[];
		showDates?: boolean;
		/** Habit goals: times per week. */
		showTarget?: boolean;
	} = $props();
	const v = (k: string) => String(values[k] ?? '');
</script>

<div>
	<label class="label" for="title">{m.goal_title()}</label>
	<input class="input" id="title" name="title" required maxlength="255" value={v('title')} />
</div>
<div>
	<label class="label" for="description">{m.goal_description()}</label>
	<textarea class="input" id="description" name="description" rows="2">{v('description')}</textarea>
</div>
<div>
	<label class="label" for="why">{m.goal_why()}</label>
	<textarea class="input" id="why" name="why" rows="2">{v('why')}</textarea>
</div>
<div>
	<label class="label" for="area">{m.goal_area()}</label>
	<input
		class="input"
		id="area"
		name="area"
		maxlength="64"
		list="area-options"
		placeholder={m.goal_area_placeholder()}
		value={v('area')}
	/>
	<datalist id="area-options">
		{#each areas as a (a)}<option value={a}></option>{/each}
	</datalist>
</div>
{#if showTarget}
	<div>
		<label class="label" for="weeklyTarget">{m.goal_weekly_target()}</label>
		<input
			class="input max-w-28"
			id="weeklyTarget"
			name="weeklyTarget"
			type="number"
			min="1"
			max="7"
			required
			value={String(values.weeklyTarget ?? 3)}
		/>
	</div>
{/if}
{#if showDates}
	<div class="grid grid-cols-2 gap-3">
		<div>
			<label class="label" for="startDate">{m.goal_start_date()}</label>
			<input class="input" id="startDate" name="startDate" type="date" value={v('startDate')} />
		</div>
		<div>
			<label class="label" for="targetDate">{m.goal_target_date()}</label>
			<input class="input" id="targetDate" name="targetDate" type="date" value={v('targetDate')} />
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
		value={String(values.inactivityDays ?? 7)}
	/>
</div>
