import { m } from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';

/** "day" / "days" for a count; Serbian uses the singular for 1, 21, 31... but not 11. */
export function dayWord(n: number): string {
	const one = getLocale() === 'sr-latn' ? n % 10 === 1 && n % 100 !== 11 : n === 1;
	return one ? m.counter_unit_one() : m.counter_unit_many();
}
