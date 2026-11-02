import { TZDate } from '@date-fns/tz';

/** Start (00:00 local) of the week containing `now`, in the user's zone, as a UTC instant. */
export function startOfWeek(now: Date, timeZone: string, weekStart: 0 | 1): Date {
	const z = new TZDate(now.getTime(), timeZone);
	const back = (z.getDay() - weekStart + 7) % 7;
	z.setDate(z.getDate() - back);
	z.setHours(0, 0, 0, 0);
	return new Date(z.getTime());
}
