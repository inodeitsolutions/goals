import { TZDate } from '@date-fns/tz';

/** `YYYY-MM-DDTHH:mm` typed in the user's zone (datetime-local) -> the UTC instant. */
export function localToUtc(local: string, timeZone: string): Date {
	const [d, t] = local.split('T');
	const [y, mo, da] = d.split('-').map(Number);
	const [h, mi] = (t ?? '00:00').split(':').map(Number);
	return new Date(new TZDate(y, mo - 1, da, h, mi, 0, timeZone).getTime());
}
