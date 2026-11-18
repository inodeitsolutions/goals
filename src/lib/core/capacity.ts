/**
 * Planned effort against the time the user has. Durations are minutes; a task without an
 * estimate adds nothing but is counted, so a light-looking day with many unknowns stands out.
 */
export interface Capacity {
	/** Minutes per Monday-Friday; null = not set. */
	weekdayMin: number | null;
	/** Minutes per Saturday/Sunday; null = not set. */
	weekendMin: number | null;
}

export interface Load {
	minutes: number;
	/** Open tasks without an estimate. */
	unestimated: number;
	/** Minutes available, null when no capacity is set. */
	capacity: number | null;
	over: boolean;
}

type Planned = { status: 'open' | 'completed'; durationMin?: number | null };

export const isWeekend = (day: string): boolean => {
	const [y, m, d] = day.split('-').map(Number);
	const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
	return wd === 0 || wd === 6;
};

export const capacityOf = (day: string, cap: Capacity): number | null =>
	isWeekend(day) ? cap.weekendMin : cap.weekdayMin;

/** Load of the open tasks in one list (a day column, overdue, ...). */
export function loadOf(tasks: Planned[], capacity: number | null): Load {
	const open = tasks.filter((t) => t.status === 'open');
	const minutes = open.reduce((a, t) => a + (t.durationMin ?? 0), 0);
	return {
		minutes,
		unestimated: open.filter((t) => !t.durationMin).length,
		capacity,
		over: capacity !== null && minutes > capacity
	};
}

/**
 * The rest of a week: days before `today` are left out (their open tasks are overdue and shown
 * apart). Null when the whole week is past.
 */
export function weekLoad(
	byDay: Record<string, Planned[]>,
	days: string[],
	today: string,
	cap: Capacity
): Load | null {
	const ahead = days.filter((d) => d >= today);
	if (ahead.length === 0) return null;
	const parts = ahead.map((d) => loadOf(byDay[d] ?? [], capacityOf(d, cap)));
	const caps = parts.map((p) => p.capacity).filter((c): c is number => c !== null);
	const minutes = parts.reduce((a, p) => a + p.minutes, 0);
	const capacity = caps.length ? caps.reduce((a, c) => a + c, 0) : null;
	return {
		minutes,
		unestimated: parts.reduce((a, p) => a + p.unestimated, 0),
		capacity,
		over: capacity !== null && minutes > capacity
	};
}
