<script lang="ts">
	// Tiny trend line for a handful of points; the last point is marked.
	let {
		points,
		good = null
	}: {
		points: { t: number; v: number }[];
		/** Colours the line: true green, false red, null neutral. */
		good?: boolean | null;
	} = $props();

	const W = 120;
	const H = 32;
	const path = $derived.by(() => {
		if (points.length < 2) return null;
		const t0 = points[0].t;
		const t1 = points.at(-1)!.t;
		const vs = points.map((p) => p.v);
		const lo = Math.min(...vs);
		const hi = Math.max(...vs);
		const x = (t: number) => (t1 === t0 ? W / 2 : ((t - t0) / (t1 - t0)) * (W - 4) + 2);
		const y = (v: number) => (hi === lo ? H / 2 : H - 3 - ((v - lo) / (hi - lo)) * (H - 6));
		const xy = points.map((p) => [x(p.t), y(p.v)] as const);
		return {
			d: xy.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join(''),
			end: xy.at(-1)!
		};
	});
	const color = $derived(
		good === true
			? 'text-emerald-500'
			: good === false
				? 'text-red-500'
				: 'text-neutral-400 dark:text-neutral-500'
	);
</script>

{#if path}
	<svg viewBox="0 0 {W} {H}" class="h-8 w-30 {color}" aria-hidden="true">
		<path d={path.d} fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
		<circle cx={path.end[0]} cy={path.end[1]} r="2.5" fill="currentColor" />
	</svg>
{/if}
