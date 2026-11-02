import type { Direction, MetricPoint } from './types';

const DAY_MS = 86_400_000;

export interface Trend {
	slopePerDay: number;
	/** Fitted value at `now`, smoother than the latest raw measurement. */
	fittedNow: number;
	towardTarget: boolean;
	/** Date the fitted line crosses the target, null if never / moving away. */
	eta: Date | null;
	points: number;
}

export interface TrendOptions {
	windowDays?: number;
	minPoints?: number;
}

/**
 * Least-squares line over the last `windowDays` days. Returns null when there
 * are fewer than `minPoints` measurements or all of them share one timestamp.
 */
export function computeTrend(
	points: MetricPoint[],
	target: number,
	direction: Direction,
	now: Date,
	{ windowDays = 28, minPoints = 3 }: TrendOptions = {}
): Trend | null {
	const from = now.getTime() - windowDays * DAY_MS;
	const win = points.filter((p) => p.at.getTime() >= from && p.at.getTime() <= now.getTime());
	if (win.length < minPoints) return null;

	const xs = win.map((p) => (p.at.getTime() - from) / DAY_MS);
	const ys = win.map((p) => p.value);
	const n = win.length;
	const mx = xs.reduce((a, b) => a + b, 0) / n;
	const my = ys.reduce((a, b) => a + b, 0) / n;
	let sxx = 0;
	let sxy = 0;
	for (let i = 0; i < n; i++) {
		sxx += (xs[i] - mx) ** 2;
		sxy += (xs[i] - mx) * (ys[i] - my);
	}
	if (sxx === 0) return null;

	const slope = sxy / sxx;
	const intercept = my - slope * mx;
	const xNow = windowDays;
	const fittedNow = intercept + slope * xNow;

	const towardTarget = direction === 'down' ? slope < 0 : slope > 0;
	const reached = direction === 'down' ? fittedNow <= target : fittedNow >= target;
	let eta: Date | null = null;
	if (reached) eta = now;
	else if (towardTarget) {
		const days = (target - fittedNow) / slope;
		eta = new Date(now.getTime() + days * DAY_MS);
	}
	return { slopePerDay: slope, fittedNow, towardTarget, eta, points: n };
}
