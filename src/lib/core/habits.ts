import { addDays, weekStartOf } from './calendar';

/**
 * Habit goals ("3x a week"): check-ins are date-only strings in the user's zone, counted per
 * week against a weekly quota.
 */
export interface HabitWeek {
	/** First day of the week. */
	start: string;
	done: number;
	met: boolean;
}

/** The last `n` weeks up to and including the current one, oldest first. */
export function habitWeeks(
	days: string[],
	today: string,
	weekStart: 0 | 1,
	target: number,
	n: number
): HabitWeek[] {
	const current = weekStartOf(today, weekStart);
	const set = new Set(days);
	return Array.from({ length: n }, (_, i) => {
		const start = addDays(current, (i - n + 1) * 7);
		let done = 0;
		for (let d = 0; d < 7; d++) if (set.has(addDays(start, d))) done++;
		return { start, done, met: done >= target };
	});
}

/**
 * Consecutive weeks that met the quota. The current week counts once it is met; until then it
 * does not break the streak, which runs back from last week.
 */
export function habitStreak(weeks: HabitWeek[]): number {
	const past = weeks.at(-1)?.met ? weeks : weeks.slice(0, -1);
	let n = 0;
	for (let i = past.length - 1; i >= 0 && past[i].met; i--) n++;
	return n;
}

/** The quota can no longer be reached this week, even with a check-in every remaining day. */
export function habitBehind(
	done: number,
	target: number,
	today: string,
	weekStart: 0 | 1
): boolean {
	const start = weekStartOf(today, weekStart);
	let left = 0; // days still open, today included
	for (let d = 0; d < 7; d++) if (addDays(start, d) >= today) left++;
	return done + left < target;
}

/** Weeks whose first day falls in [from, to) and is not after `today`, oldest first. */
export function habitWeeksBetween(
	days: string[],
	from: string,
	to: string,
	today: string,
	weekStart: 0 | 1,
	target: number
): HabitWeek[] {
	const set = new Set(days);
	const out: HabitWeek[] = [];
	let start = weekStartOf(from, weekStart);
	if (start < from) start = addDays(start, 7);
	for (; start < to && start <= today; start = addDays(start, 7)) {
		let done = 0;
		for (let d = 0; d < 7; d++) if (set.has(addDays(start, d))) done++;
		out.push({ start, done, met: done >= target });
	}
	return out;
}
