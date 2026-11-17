import { z } from 'zod';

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
