<script lang="ts" module>
	import type { WeatherKind } from '../core/weather';

	// Stroke icons on a 24x24 grid, inlined like Icon.svelte. Clear and partly cloudy have a
	// night variant.
	const CLOUD = 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242';
	const PATHS: Record<WeatherKind | 'clear_night' | 'partly_night', string> = {
		clear:
			'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2 M12 20v2 M4.93 4.93l1.41 1.41 M17.66 17.66l1.41 1.41 M2 12h2 M20 12h2 M6.34 17.66l-1.41 1.41 M19.07 4.93l-1.41 1.41',
		clear_night: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z',
		partly:
			'M12 2v2 M4.93 4.93l1.41 1.41 M20 12h2 M19.07 4.93l-1.41 1.41 M15.947 12.65a4 4 0 0 0-5.925-4.128 M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6z',
		partly_night:
			'M10.188 8.5A6 6 0 0 1 16 4a1 1 0 0 0 6 6 6 6 0 0 1-3 5.197 M13 16a3 3 0 1 1 0 6H7a5 5 0 1 1 4.9-6z',
		cloudy: 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z',
		fog: `${CLOUD} M16 17H7 M17 21H9`,
		drizzle: `${CLOUD} M8 19v1 M8 14v1 M16 19v1 M16 14v1 M12 21v1 M12 16v1`,
		rain: `${CLOUD} M16 14v6 M8 14v6 M12 16v6`,
		snow: `${CLOUD} M8 15h.01 M8 19h.01 M12 17h.01 M12 21h.01 M16 15h.01 M16 19h.01`,
		storm: 'M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973 M13 12l-3 5h4l-3 5'
	};
</script>

<script lang="ts">
	let {
		kind,
		isDay = true,
		class: cls = 'size-6'
	}: { kind: WeatherKind; isDay?: boolean; class?: string } = $props();

	const path = $derived(
		!isDay && (kind === 'clear' || kind === 'partly') ? PATHS[`${kind}_night`] : PATHS[kind]
	);
</script>

<svg
	class="shrink-0 {cls}"
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.75"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
>
	<path d={path} />
</svg>
