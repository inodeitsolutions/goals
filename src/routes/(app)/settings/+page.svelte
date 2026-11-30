<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let theme = $state('auto');
	const hoursOf = (min: number | null) => (min === null ? '' : String(min / 60));

	$effect(() => {
		try {
			theme = localStorage.getItem('theme') ?? 'auto';
		} catch {
			/* storage unavailable */
		}
	});

	function setTheme(value: string) {
		theme = value;
		try {
			if (value === 'auto') localStorage.removeItem('theme');
			else localStorage.setItem('theme', value);
		} catch {
			/* storage unavailable */
		}
		const dark =
			value === 'dark' || (value === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
		document.documentElement.classList.toggle('dark', dark);
	}
</script>

<h1 class="page-title mb-4">{m.settings_title()}</h1>

<form
	method="POST"
	action="?/save"
	use:enhance={() =>
		async ({ update }) =>
			update({ reset: false })}
	class="card flex max-w-md flex-col gap-4"
>
	<div>
		<label class="label" for="locale">{m.language()}</label>
		<select class="input" id="locale" name="locale" value={data.user.locale}>
			<option value="sr-latn">{m.lang_sr()}</option>
			<option value="en">{m.lang_en()}</option>
		</select>
	</div>
	<div>
		<label class="label" for="timezone">{m.timezone()}</label>
		<select class="input" id="timezone" name="timezone" value={data.user.timezone}>
			{#each data.timezones as tz (tz)}<option value={tz}>{tz}</option>{/each}
		</select>
	</div>
	<div>
		<label class="label" for="weekStart">{m.week_start()}</label>
		<select class="input" id="weekStart" name="weekStart" value={String(data.user.weekStart)}>
			<option value="1">{m.monday()}</option>
			<option value="0">{m.sunday()}</option>
		</select>
	</div>
	<fieldset>
		<legend class="label">{m.capacity_title()}</legend>
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label class="muted mb-1 block text-xs" for="capWd">{m.capacity_weekday()}</label>
				<input
					class="input"
					id="capWd"
					name="capacityWeekdayMin"
					type="number"
					min="0"
					max="24"
					step="0.5"
					value={hoursOf(data.user.capacityWeekdayMin)}
				/>
			</div>
			<div>
				<label class="muted mb-1 block text-xs" for="capWe">{m.capacity_weekend()}</label>
				<input
					class="input"
					id="capWe"
					name="capacityWeekendMin"
					type="number"
					min="0"
					max="24"
					step="0.5"
					value={hoursOf(data.user.capacityWeekendMin)}
				/>
			</div>
		</div>
		<p class="muted mt-1 text-xs">{m.capacity_hint()}</p>
	</fieldset>
	<div class="flex items-center gap-3">
		<button class="btn">{m.save()}</button>
		{#if form?.saved}<span class="muted">{m.saved()}</span>{/if}
	</div>
</form>

<div class="card mt-4 max-w-md">
	<div class="label">{m.theme()}</div>
	<div class="seg">
		{#each [['auto', m.theme_auto()], ['light', m.theme_light()], ['dark', m.theme_dark()]] as [v, label] (v)}
			<button
				type="button"
				class="seg-item {theme === v ? 'seg-on' : ''}"
				aria-pressed={theme === v}
				onclick={() => setTheme(v)}>{label}</button
			>
		{/each}
	</div>
</div>

<div class="card mt-4 flex max-w-md flex-col gap-3" id="weather">
	<h3 class="font-medium">{m.weather_title()}</h3>
	{#if data.user.weatherPlace}
		<form method="POST" action="?/weatherClear" use:enhance class="flex items-center gap-3">
			<span class="min-w-0 flex-1 text-sm">
				{m.weather_current({ place: data.user.weatherPlace })}
			</span>
			<button class="btn-ghost shrink-0">{m.weather_remove()}</button>
		</form>
	{/if}
	<form method="POST" action="?/weatherSearch" use:enhance class="flex items-end gap-2">
		<div class="min-w-0 flex-1">
			<label class="label" for="city">{m.weather_city()}</label>
			<input class="input" id="city" name="city" minlength="2" maxlength="80" required />
		</div>
		<button class="btn-ghost">{m.weather_search()}</button>
	</form>
	{#if form && 'weatherError' in form}
		<p class="error-text">
			{form.weatherError === 'none' ? m.weather_none_found() : m.weather_search_failed()}
		</p>
	{/if}
	{#if form && 'places' in form && form.places}
		<div>
			<div class="label">{m.weather_pick()}</div>
			<ul class="flex flex-col gap-1">
				{#each form.places as p (`${p.lat},${p.lon},${p.label}`)}
					<li>
						<form method="POST" action="?/weatherSet" use:enhance>
							<input type="hidden" name="label" value={p.label} />
							<input type="hidden" name="lat" value={p.lat} />
							<input type="hidden" name="lon" value={p.lon} />
							<button class="btn-ghost w-full justify-start text-left">{p.label}</button>
						</form>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
	<p class="muted text-xs">{m.weather_hint()}</p>
</div>

<h2 class="section-title mt-8 mb-3">{m.account_title()}</h2>

<form method="POST" action="?/password" use:enhance class="card flex max-w-md flex-col gap-3">
	<h3 class="font-medium">{m.password_change()}</h3>
	<div>
		<label class="label" for="cur">{m.password_current()}</label>
		<input
			class="input"
			id="cur"
			name="current"
			type="password"
			autocomplete="current-password"
			required
		/>
	</div>
	<div>
		<label class="label" for="nxt">{m.password_new()}</label>
		<input
			class="input"
			id="nxt"
			name="next"
			type="password"
			autocomplete="new-password"
			minlength="10"
			required
		/>
	</div>
	{#if form && 'passwordError' in form}
		<p class="error-text">
			{form.passwordError === 'wrong' ? m.password_wrong() : m.password_too_short()}
		</p>
	{/if}
	{#if form && 'passwordChanged' in form}<p class="text-sm text-emerald-700">
			{m.password_changed()}
		</p>{/if}
	<div><button class="btn">{m.save()}</button></div>
</form>

<div class="card mt-4 max-w-md">
	<h3 class="font-medium">{m.export_title()}</h3>
	<p class="muted my-2">{m.export_desc()}</p>
	<a class="btn-ghost" href="/settings/export" download>{m.export_button()}</a>
</div>

<form
	method="POST"
	action="?/deleteAccount"
	class="card mt-4 flex max-w-md flex-col gap-3 border-red-300 dark:border-red-900"
	use:enhance={({ cancel }) => {
		if (!confirm(m.delete_account_confirm())) cancel();
	}}
>
	<h3 class="font-medium text-red-700 dark:text-red-400">{m.delete_account_title()}</h3>
	<p class="muted">{m.delete_account_desc()}</p>
	<div>
		<label class="label" for="delpw">{m.password()}</label>
		<input
			class="input"
			id="delpw"
			name="password"
			type="password"
			autocomplete="current-password"
			required
		/>
	</div>
	{#if form && 'deleteError' in form}<p class="error-text">{m.password_wrong()}</p>{/if}
	<div><button class="btn-danger">{m.delete_account_button()}</button></div>
</form>
