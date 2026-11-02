import { getLocale } from '#lib/paraglide/runtime.js';

const intlLocale = () => (getLocale() === 'sr-latn' ? 'sr-Latn' : 'en');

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
