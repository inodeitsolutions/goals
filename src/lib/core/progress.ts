import type { Direction } from './types';

export interface MetricGoalSpec {
	start: number;
	target: number;
	direction: Direction;
}

/** Progress in [0, 1]. Overshooting the target counts as 1, moving away as 0. */
export function metricProgress(spec: MetricGoalSpec, current: number): number {
	const { start, target, direction } = spec;
	const span = direction === 'down' ? start - target : target - start;
	if (span <= 0) return current === target ? 1 : 0;
	const done = direction === 'down' ? start - current : current - start;
	return Math.min(1, Math.max(0, done / span));
}

export function isTargetReached(spec: MetricGoalSpec, current: number): boolean {
	return spec.direction === 'down' ? current <= spec.target : current >= spec.target;
}

/** Share of completed items, 0 when there are none. */
export function ratioDone(done: number, total: number): number {
	return total <= 0 ? 0 : Math.min(1, done / total);
}
