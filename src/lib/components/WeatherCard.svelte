<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { Forecast, WeatherKind } from '../core/weather';
	import WeatherIcon from './WeatherIcon.svelte';

	// Today's weather: current conditions on a sky-coloured card plus the coming hours.
	let { forecast, place }: { forecast: Forecast; place: string | null } = $props();

	const label: Record<WeatherKind, () => string> = {
		clear: m.weather_clear,
		partly: m.weather_partly,
		cloudy: m.weather_cloudy,
		fog: m.weather_fog,
		drizzle: m.weather_drizzle,
		rain: m.weather_rain,
		snow: m.weather_snow,
		storm: m.weather_storm
	};
	const sky: Record<WeatherKind, string> = {
		clear: 'from-sky-500 to-blue-600',
		partly: 'from-sky-500 to-slate-500',
		cloudy: 'from-slate-500 to-slate-600',
		fog: 'from-slate-400 to-slate-600',
		drizzle: 'from-slate-500 to-sky-700',
		rain: 'from-slate-600 to-blue-800',
		snow: 'from-sky-400 to-slate-500',
		storm: 'from-slate-700 to-indigo-900'
	};
	const now = $derived(forecast.now);
	const gradient = $derived(now.isDay ? sky[now.kind] : 'from-slate-800 to-indigo-950');
	const deg = (t: number) => `${Math.round(t)}°`;
</script>

<section
	class="flex flex-col gap-4 rounded-2xl bg-linear-to-br p-4 text-white shadow-xs {gradient}"
	aria-label={m.weather_title()}
>
	<div class="flex items-start justify-between gap-3">
		<div class="min-w-0">
			{#if place}<div class="truncate text-sm text-white/80">{place.split(',')[0]}</div>{/if}
			<div class="flex items-center gap-3">
				<span class="text-5xl leading-none font-semibold tracking-tight tabular-nums"
					>{deg(now.temp)}</span
				>
				<WeatherIcon kind={now.kind} isDay={now.isDay} class="size-11" />
			</div>
			<div class="mt-1.5 font-medium">{label[now.kind]()}</div>
		</div>
		<div class="shrink-0 text-right text-sm text-white/85 tabular-nums">
			<div class="font-medium text-white">↑ {deg(forecast.high)} · ↓ {deg(forecast.low)}</div>
			<div>{m.weather_feels({ t: Math.round(now.feels) })}</div>
			{#if forecast.rainChance !== null}
				<div>{m.weather_rain_chance({ p: Math.round(forecast.rainChance) })}</div>
			{/if}
			<div>{m.weather_wind({ v: Math.round(now.wind) })}</div>
		</div>
	</div>

	{#if forecast.hours.length}
		<ul class="flex justify-between gap-1 border-t border-white/20 pt-3 text-center text-sm">
			{#each forecast.hours as h (h.time)}
				<li class="flex min-w-0 flex-1 flex-col items-center gap-1">
					<span class="text-xs text-white/75 tabular-nums">{h.time}</span>
					<WeatherIcon kind={h.kind} isDay={h.isDay} class="size-5" />
					<span class="font-medium tabular-nums">{deg(h.temp)}</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>
