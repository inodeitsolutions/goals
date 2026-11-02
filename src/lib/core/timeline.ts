import { addDays, daysBetween } from './calendar';
import type { PhaseStatus } from './types';

export interface TimelinePhaseInput {
	id: string;
	title: string;
	startDate: string | null;
	dueDate: string;
	done: boolean;
	status: PhaseStatus;
}

export interface TimelineBar {
	id: string;
	title: string;
	start: string;
	end: string;
	leftPct: number;
	widthPct: number;
	status: PhaseStatus;
}

export interface Timeline {
	bars: TimelineBar[];
	/** Position of "today" (0-100), null when it is far outside the plan. */
	todayPct: number | null;
	deadlinePct: number | null;
	/** First-of-month ticks inside the range. */
	months: { date: string; leftPct: number }[];
	from: string;
	to: string;
}

const DEFAULT_SPAN_DAYS = 14;
const MIN_BAR_PCT = 1.5;
const TODAY_REACH_DAYS = 60;

/**
 * Lays phases out on a shared date axis. A phase without a start begins when the previous phase
 * (by due date) ends, else at the goal start, else DEFAULT_SPAN_DAYS before its deadline.
 */
export function buildTimeline(
	phases: TimelinePhaseInput[],
	opts: { goalStart: string | null; goalDeadline: string | null; today: string }
): Timeline | null {
	if (phases.length === 0) return null;
	const sorted = [...phases].sort((a, b) => a.dueDate.localeCompare(b.dueDate));

	const spans = sorted.map((p, i) => {
		const guess =
			p.startDate ??
			sorted[i - 1]?.dueDate ??
			opts.goalStart ??
			addDays(p.dueDate, -DEFAULT_SPAN_DAYS);
		return { p, start: guess > p.dueDate ? p.dueDate : guess, end: p.dueDate };
	});

	let from = spans.reduce((m, s) => (s.start < m ? s.start : m), spans[0].start);
	let to = spans.reduce((m, s) => (s.end > m ? s.end : m), spans[0].end);
	if (opts.goalDeadline && opts.goalDeadline > to) to = opts.goalDeadline;
	// Show "today" when it is near the plan, extending the axis a little to include it.
	const near =
		daysBetween(from, opts.today) >= -TODAY_REACH_DAYS &&
		daysBetween(to, opts.today) <= TODAY_REACH_DAYS;
	if (near && opts.today < from) from = opts.today;
	if (near && opts.today > to) to = opts.today;

	const total = Math.max(1, daysBetween(from, to));
	const pct = (d: string) => (daysBetween(from, d) / total) * 100;

	const months: Timeline['months'] = [];
	for (
		let d = `${from.slice(0, 7)}-01`;
		d <= to;
		d = `${addDays(`${d.slice(0, 7)}-28`, 4).slice(0, 7)}-01`
	) {
		if (d >= from) months.push({ date: d, leftPct: pct(d) });
	}

	return {
		from,
		to,
		bars: spans.map(({ p, start, end }) => ({
			id: p.id,
			title: p.title,
			start,
			end,
			leftPct: pct(start),
			widthPct: Math.max(MIN_BAR_PCT, pct(end) - pct(start)),
			status: p.status
		})),
		todayPct: near ? pct(opts.today) : null,
		deadlinePct: opts.goalDeadline ? pct(opts.goalDeadline) : null,
		months
	};
}
