/**
 * Calendar quarters as date-only strings: a quarter is identified by its first day
 * ("2026-10-01" = Q4 2026), and `end` is the first day of the next quarter (exclusive).
 */
export interface Quarter {
	start: string;
	end: string;
	year: number;
	/** 1..4 */
	q: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

function make(year: number, q: number): Quarter {
	const next = q === 4 ? { y: year + 1, q: 1 } : { y: year, q: q + 1 };
	return {
		start: `${year}-${pad((q - 1) * 3 + 1)}-01`,
		end: `${next.y}-${pad((next.q - 1) * 3 + 1)}-01`,
		year,
		q
	};
}

/** The quarter a date falls in. */
export function quarterOf(day: string): Quarter {
	const year = Number(day.slice(0, 4));
	const month = Number(day.slice(5, 7));
	return make(year, Math.floor((month - 1) / 3) + 1);
}

export function previousQuarter(day: string): Quarter {
	const { year, q } = quarterOf(day);
	return q === 1 ? make(year - 1, 4) : make(year, q - 1);
}

/** First days of the three months of a quarter. */
export const quarterMonths = (qt: Quarter): string[] =>
	[0, 1, 2].map((i) => `${qt.year}-${pad((qt.q - 1) * 3 + 1 + i)}-01`);

/** The month (first day) a date falls in. */
export const monthOf = (day: string): string => `${day.slice(0, 7)}-01`;
