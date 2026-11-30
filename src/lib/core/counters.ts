import { daysBetween } from './calendar';

/**
 * Day counters ("no alcohol since ..."): whole days since a start date. A restart keeps the
 * longest run, so the record survives.
 */
const MILESTONES = [7, 14, 30, 60, 90, 180, 365];

export interface CounterState {
	/** Whole days of the current run; 0 on the start day and before it. */
	days: number;
	/** Days until a start date in the future; 0 once the run has begun. */
	startsIn: number;
	/** Longest run so far, the current one included. */
	best: number;
	/** The milestone the run is heading for. */
	next: number;
	/** Progress from the previous milestone to the next one, 0..1. */
	ratio: number;
}

/** The milestone before (0 if none) and after `days`; past a year they come every year. */
export function milestonesAround(days: number): { prev: number; next: number } {
	const next = MILESTONES.find((m) => m > days);
	if (next !== undefined) {
		const i = MILESTONES.indexOf(next);
		return { prev: i === 0 ? 0 : MILESTONES[i - 1], next };
	}
	const prev = Math.floor(days / 365) * 365;
	return { prev, next: prev + 365 };
}

export function counterState(startDate: string, bestDays: number, today: string): CounterState {
	const diff = daysBetween(startDate, today);
	const days = Math.max(0, diff);
	const { prev, next } = milestonesAround(days);
	return {
		days,
		startsIn: Math.max(0, -diff),
		best: Math.max(bestDays, days),
		next,
		ratio: (days - prev) / (next - prev)
	};
}
