import { getLocale } from '#lib/paraglide/runtime.js';

export const intlLocale = () => (getLocale() === 'sr-latn' ? 'sr-Latn' : 'en');

export function fmtNumber(value: number, decimals = 1): string {
	return new Intl.NumberFormat(intlLocale(), {
		minimumFractionDigits: decimals,
		maximumFractionDigits: decimals
	}).format(value);
}

/** `YYYY-MM-DD` or ISO instant -> localized short date. */
export function fmtDate(value: string | Date): string {
	const d =
		typeof value === 'string'
			? new Date(value.length === 10 ? `${value}T00:00:00Z` : value)
			: value;
	return new Intl.DateTimeFormat(intlLocale(), {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone: 'UTC'
	}).format(d);
}

export function fmtDateTime(value: Date, timeZone: string): string {
	return new Intl.DateTimeFormat(intlLocale(), {
		dateStyle: 'medium',
		timeStyle: 'short',
		timeZone
	}).format(value);
}

const day = (d: string) => new Date(`${d}T00:00:00Z`);

/** Board helpers: `YYYY-MM-DD` shown as calendar dates, independent of the viewer's zone. */
export const fmtWeekday = (d: string, style: 'short' | 'long' = 'short') =>
	new Intl.DateTimeFormat(intlLocale(), { weekday: style, timeZone: 'UTC' }).format(day(d));
export const fmtDayMonth = (d: string) =>
	new Intl.DateTimeFormat(intlLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
		day(d)
	);
export const fmtMonthYear = (d: string) =>
	new Intl.DateTimeFormat(intlLocale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
		day(d)
	);
export const fmtDayNumber = (d: string) => String(Number(d.slice(8, 10)));

/** Effort in minutes as "1 h 30 min" (same units in both languages). */
export function fmtDuration(min: number): string {
	const h = Math.floor(min / 60);
	const m = min % 60;
	return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`;
}
