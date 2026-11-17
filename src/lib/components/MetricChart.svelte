<script lang="ts">
	import { onMount } from 'svelte';
	import uPlot from 'uplot';
	import 'uplot/dist/uPlot.min.css';
	import { computeTrend } from '../core/trend';
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate, intlLocale } from '../format';

	export interface ChartSeries {
		name: string;
		points: { t: number; v: number }[];
	}

	let {
		series,
		target = null,
		direction = 'down'
	}: { series: ChartSeries[]; target?: number | null; direction?: 'up' | 'down' } = $props();

	let el: HTMLDivElement;
	const COLORS = ['#2563eb', '#dc2626', '#d97706'];

	onMount(() => {
		const css = getComputedStyle(document.body);
		const fg = css.color;
		const grid = 'rgba(128,128,128,0.2)';
		const single = series.length === 1 ? series[0] : null;

		// uPlot wants one shared x axis in seconds; join() aligns series with different timestamps.
		const tables = series.map(
			(s) => [s.points.map((p) => p.t / 1000), s.points.map((p) => p.v)] as uPlot.AlignedData
		);
		const lines: { name: string; color: string; dash?: number[]; width: number }[] = series.map(
			(s, i) => ({
				name: s.name,
				color: COLORS[i % COLORS.length],
				width: 2
			})
		);
		let extra: uPlot.AlignedData[] = [];

		if (single && single.points.length) {
			const first = single.points[0].t / 1000;
			const last = single.points.at(-1)!.t / 1000;
			if (target !== null) {
				extra.push([
					[first, last],
					[target, target]
				]);
				lines.push({ name: m.chart_target(), color: '#16a34a', dash: [6, 4], width: 1.5 });
			}
			const trend =
				target !== null
					? computeTrend(
							single.points.map((p) => ({ at: new Date(p.t), value: p.v })),
							target,
							direction,
							new Date()
						)
					: null;
			if (trend) {
				const now = Date.now();
				const end = Math.min(trend.eta?.getTime() ?? now + 14 * 86_400_000, now + 120 * 86_400_000);
				const start = now - 28 * 86_400_000;
				const y = (t: number) => trend.fittedNow + trend.slopePerDay * ((t - now) / 86_400_000);
				extra.push([
					[start / 1000, end / 1000],
					[y(start), y(end)]
				]);
				lines.push({ name: m.chart_trend(), color: '#9ca3af', dash: [2, 3], width: 1.5 });
			}
		}

		const data = uPlot.join([...tables, ...extra]);
		// uPlot's own date labels are US-style; use the app locale (year only on long ranges).
		const xs = data[0];
		const longRange = xs.length > 1 && xs[xs.length - 1] - xs[0] > 300 * 86_400;
		const tick = new Intl.DateTimeFormat(
			intlLocale(),
			longRange ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }
		);
		const opts: uPlot.Options = {
			width: el.clientWidth,
			height: 260,
			legend: { show: lines.length > 1 },
			scales: { x: { time: true } },
			axes: [
				{
					stroke: fg,
					grid: { stroke: grid },
					ticks: { stroke: grid },
					values: (_u, splits) => splits.map((t) => tick.format(new Date(t * 1000)))
				},
				{ stroke: fg, grid: { stroke: grid }, ticks: { stroke: grid } }
			],
			series: [
				{
					label: m.chart_date(),
					value: (_u, t) => (t == null ? '' : fmtDate(new Date(t * 1000)))
				},
				...lines.map((l) => ({
					label: l.name,
					stroke: l.color,
					width: l.width,
					dash: l.dash,
					spanGaps: true,
					points: { show: !l.dash }
				}))
			]
		};
		const plot = new uPlot(opts, data, el);
		const ro = new ResizeObserver(() => plot.setSize({ width: el.clientWidth, height: 260 }));
		ro.observe(el);
		return () => {
			ro.disconnect();
			plot.destroy();
		};
	});
</script>

<div bind:this={el} class="w-full"></div>
