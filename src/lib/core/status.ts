import type { CardStatus, PhaseStatus } from './types';

const DAY_MS = 86_400_000;

export interface CardStatusInput {
	now: Date;
	/** Latest measurement, completed task, note or phase completion. */
	lastActivity: Date | null;
	inactivityDays: number;
	/** True when the goal is provably off plan (see isMetricBehind / phases). */
	behind: boolean;
	hasData: boolean;
}

/** Precedence: behind > inactive > on_track, no_data when there is nothing to judge. */
export function cardStatus(i: CardStatusInput): CardStatus {
	if (!i.hasData && i.lastActivity === null) return 'no_data';
	if (i.behind) return 'behind';
	if (i.lastActivity === null) return 'inactive';
	const idle = (i.now.getTime() - i.lastActivity.getTime()) / DAY_MS;
	return idle > i.inactivityDays ? 'inactive' : 'on_track';
}

/**
 * Metric goal is behind when it has a deadline and either the trend moves away
 * from the target or the projected arrival is after the deadline.
 */
export function isMetricBehind(args: {
	now: Date;
	targetDate: Date | null;
	reached: boolean;
	trend: { towardTarget: boolean; eta: Date | null } | null;
}): boolean {
	const { now, targetDate, reached, trend } = args;
	if (reached || !targetDate) return false;
	// The deadline is a date (UTC midnight); the goal is only late once that day is over.
	if (now.getTime() > targetDate.getTime() + DAY_MS - 1) return true;
	if (!trend) return false;
	if (!trend.towardTarget) return true;
	return trend.eta !== null && trend.eta.getTime() > targetDate.getTime();
}

export interface PhaseInput {
	startDate: Date | null;
	dueDate: Date;
	completedAt: Date | null;
	/** Actual progress of the phase in [0, 1] (linked tasks), null if it has none. */
	progress: number | null;
}

const AT_RISK_GAP = 0.15;

export function phaseStatus(p: PhaseInput, now: Date): PhaseStatus {
	if (p.completedAt) return 'done';
	if (now.getTime() > p.dueDate.getTime() + DAY_MS - 1) return 'late';
	if (!p.startDate || now.getTime() < p.startDate.getTime()) return 'upcoming';
	if (p.progress !== null) {
		const span = p.dueDate.getTime() - p.startDate.getTime();
		const expected = span <= 0 ? 1 : (now.getTime() - p.startDate.getTime()) / span;
		if (expected - p.progress > AT_RISK_GAP) return 'at_risk';
	}
	return 'on_track';
}
