/**
 * Date-only helpers for the task board. Everything is a `YYYY-MM-DD` string and arithmetic is done
 * in UTC, so DST and the viewer's zone can never shift a task onto the wrong day.
 */
const DAY_MS = 86_400_000;

const parse = (d: string) => {
	const [y, m, day] = d.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, day));
};
const fmt = (dt: Date) => dt.toISOString().slice(0, 10);

export const addDays = (d: string, n: number): string =>
	fmt(new Date(parse(d).getTime() + n * DAY_MS));

/** Same day-of-month in another month, clamped (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(d: string, n: number): string {
	const base = parse(d);
	const target = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + n, 1));
	const last = new Date(
		Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
	).getUTCDate();
	target.setUTCDate(Math.min(base.getUTCDate(), last));
	return fmt(target);
}

/** The calendar date `now` falls on in the given IANA zone. */
export function dateIn(timeZone: string, now: Date = new Date()): string {
	return new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(now);
}

/** The seven dates of the week containing `anchor`. */
export function weekDays(anchor: string, weekStart: 0 | 1): string[] {
	const back = (parse(anchor).getUTCDay() - weekStart + 7) % 7;
	const first = addDays(anchor, -back);
	return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

/** Weeks (rows of 7 dates) covering the month of `anchor`, including leading/trailing days. */
export function monthGrid(anchor: string, weekStart: 0 | 1): string[][] {
	const firstOfMonth = `${anchor.slice(0, 7)}-01`;
	const start = weekDays(firstOfMonth, weekStart)[0];
	const daysInMonth = new Date(
		Date.UTC(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)), 0)
	).getUTCDate();
	const offset = (parse(firstOfMonth).getUTCDay() - weekStart + 7) % 7;
	const rows = Math.ceil((offset + daysInMonth) / 7);
	return Array.from({ length: rows }, (_, r) =>
		Array.from({ length: 7 }, (_, c) => addDays(start, r * 7 + c))
	);
}

export const sameMonth = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7);

export interface BoardTask {
	id: string;
	title: string;
	status: 'open' | 'completed';
	dueDate: string | null;
	/** Day it was completed (user zone); places a completed task without a due date. */
	completedDate: string | null;
	priority: 1 | 2 | 3 | 4;
	url: string | null;
	goals: { id: string; title: string }[];
	phaseTitle: string | null;
	/** Whether the source integration can complete this task from the app. */
	canComplete: boolean;
	/** Whether its due date can be changed from the app. */
	canReschedule: boolean;
	/** Effort estimate in minutes. */
	durationMin: number | null;
	/** Whether the estimate can be changed from the app. */
	canEstimate: boolean;
}

/** The day a task is shown on, or null for "no date". */
export const dayOf = (t: BoardTask): string | null =>
	t.dueDate ?? (t.status === 'completed' ? t.completedDate : null);

const byUrgency = (a: BoardTask, b: BoardTask) =>
	Number(a.status === 'completed') - Number(b.status === 'completed') ||
	b.priority - a.priority ||
	a.title.localeCompare(b.title);

/** Groups tasks by day (only days in `days`), plus overdue-open and undated columns. */
export function groupByDay(tasks: BoardTask[], days: string[], today: string) {
	const inRange = new Set(days);
	const byDay: Record<string, BoardTask[]> = Object.fromEntries(days.map((d) => [d, []]));
	const overdue: BoardTask[] = [];
	const noDate: BoardTask[] = [];
	for (const t of tasks) {
		const day = dayOf(t);
		if (t.status === 'open' && t.dueDate && t.dueDate < today) overdue.push(t);
		else if (!day) noDate.push(t);
		else if (inRange.has(day)) byDay[day].push(t);
	}
	for (const list of [overdue, noDate, ...Object.values(byDay)]) list.sort(byUrgency);
	return { overdue, noDate, byDay };
}

/** All tasks per day, for a month grid. */
export function indexByDay(tasks: BoardTask[]): Map<string, BoardTask[]> {
	const map = new Map<string, BoardTask[]>();
	for (const t of tasks) {
		const day = dayOf(t);
		if (day) map.set(day, [...(map.get(day) ?? []), t]);
	}
	for (const list of map.values()) list.sort(byUrgency);
	return map;
}

/** Whole days from `a` to `b` (positive when b is later). */
export const daysBetween = (a: string, b: string): number =>
	Math.round((parse(b).getTime() - parse(a).getTime()) / DAY_MS);

/** Start (first day) of the week that ended most recently before `today`. */
export const previousWeekStart = (today: string, weekStart: 0 | 1): string =>
	addDays(weekDays(today, weekStart)[0], -7);

/** Normalizes any date to the first day of its week. */
export const weekStartOf = (date: string, weekStart: 0 | 1): string => weekDays(date, weekStart)[0];
