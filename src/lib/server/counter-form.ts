import { fail, type RequestEvent } from '@sveltejs/kit';
import { z } from 'zod';
import { addDays, dateIn } from '../core/calendar';
import { createCounter, deleteCounter, restartCounter } from './repos/counters';

const day = z.iso.date();

/** A counter may start up to a year ahead ("from the 1st I stop ..."). */
const MAX_AHEAD_DAYS = 365;

/** New-counter form: `title` and `startDate`. Returns null for anything malformed. */
export function parseCounter(
	f: FormData,
	today: string
): { title: string; startDate: string } | null {
	const title = String(f.get('title') ?? '').trim();
	const startDate = String(f.get('startDate') ?? '');
	if (!title || title.length > 120) return null;
	if (!day.safeParse(startDate).success || startDate < '1970-01-01') return null;
	if (startDate > addDays(today, MAX_AHEAD_DAYS)) return null;
	return { title, startDate };
}

/** Form actions for the day-counter widget; spread into the actions of each page that shows it. */
export const counterActions = {
	counterAdd: async ({ request, locals }: RequestEvent) => {
		const parsed = parseCounter(await request.formData(), dateIn(locals.user!.timezone));
		if (!parsed) return fail(400, { counterInvalid: true });
		await createCounter({ userId: locals.user!.id }, parsed);
	},
	counterRestart: async ({ request, locals }: RequestEvent) => {
		const id = String((await request.formData()).get('id') ?? '');
		await restartCounter({ userId: locals.user!.id }, id, dateIn(locals.user!.timezone));
	},
	counterDelete: async ({ request, locals }: RequestEvent) => {
		const id = String((await request.formData()).get('id') ?? '');
		await deleteCounter({ userId: locals.user!.id }, id);
	}
};
