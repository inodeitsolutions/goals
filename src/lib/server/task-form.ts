import { z } from 'zod';
import { addDays } from '../core/calendar';

const day = z.iso.date();

/**
 * Reschedule form: `id` plus `dueDate` (a day, '' for no date, or `__pick` to take the `pick`
 * date input). Returns null for anything malformed.
 */
export function parseReschedule(f: FormData): { id: string; dueDate: string | null } | null {
	const id = String(f.get('id') ?? '');
	let raw = String(f.get('dueDate') ?? '');
	if (raw === '__pick') raw = String(f.get('pick') ?? '');
	if (!id) return null;
	if (raw === '' && f.get('dueDate') !== '__pick') return { id, dueDate: null };
	return day.safeParse(raw).success ? { id, dueDate: raw } : null;
}

/** Longest estimate accepted, in minutes (a full day). */
export const MAX_ESTIMATE_MIN = 1440;

/**
 * Estimate form: `id` plus `minutes` (a number, '' to clear, or `__pick` to take the `custom`
 * input). Returns null for anything malformed or out of range.
 */
export function parseEstimate(f: FormData): { id: string; minutes: number | null } | null {
	const id = String(f.get('id') ?? '');
	const picked = f.get('minutes') === '__pick';
	const raw = String((picked ? f.get('custom') : f.get('minutes')) ?? '').trim();
	if (!id) return null;
	if (raw === '' && !picked) return { id, minutes: null };
	const n = Number(raw);
	return Number.isInteger(n) && n > 0 && n <= MAX_ESTIMATE_MIN ? { id, minutes: n } : null;
}

/** How far back a habit check-in can still be changed. */
export const HABIT_EDIT_DAYS = 14;

/**
 * Habit check-in form: `goalId`, `day` and `done` ('1' or '0'). Days after `today` or older than
 * HABIT_EDIT_DAYS are refused.
 */
export function parseHabitCheck(
	f: FormData,
	today: string
): { goalId: string; day: string; done: boolean } | null {
	const goalId = String(f.get('goalId') ?? '');
	const raw = String(f.get('day') ?? '');
	if (!goalId || !day.safeParse(raw).success || raw > today) return null;
	if (raw < addDays(today, -HABIT_EDIT_DAYS)) return null;
	return { goalId, day: raw, done: f.get('done') === '1' };
}
