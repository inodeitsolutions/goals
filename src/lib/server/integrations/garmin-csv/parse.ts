import Papa from 'papaparse';
import { localToUtc } from '../../time';
import type { MetricEntryInput, UploadPreview } from '../sdk';

/**
 * Parsers for the CSV exports of Garmin Connect (Reports > export). Each report type has its own
 * layout, so the format is detected from the header, never from the file name.
 */

const MONTHS: Record<string, number> = {
	jan: 1,
	feb: 2,
	mar: 3,
	apr: 4,
	may: 5,
	jun: 6,
	jul: 7,
	aug: 8,
	sep: 9,
	oct: 10,
	nov: 11,
	dec: 12
};
const LB_TO_KG = 0.45359237;

interface Ymd {
	y: number;
	m: number;
	d: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "Nov 2, 2026" */
function parseLongDate(s: string): Ymd | null {
	const m = /^([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})$/.exec(s.trim());
	const mon = m && MONTHS[m[1].toLowerCase()];
	return m && mon ? { y: Number(m[3]), m: mon, d: Number(m[2]) } : null;
}

/** "Dec 2025" -> first of that month */
function parseMonthYear(s: string): Ymd | null {
	const m = /^([A-Za-z]{3})[a-z]* (\d{4})$/.exec(s.trim());
	const mon = m && MONTHS[m[1].toLowerCase()];
	return m && mon ? { y: Number(m[2]), m: mon, d: 1 } : null;
}

/** "8:50 AM" -> [8, 50] */
function parseTime(s: string): [number, number] | null {
	const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(s.trim());
	if (!m) return null;
	let h = Number(m[1]);
	const ampm = m[3]?.toUpperCase();
	if (ampm === 'PM' && h < 12) h += 12;
	if (ampm === 'AM' && h === 12) h = 0;
	return [h, Number(m[2])];
}

/** "156.4 kg" -> { value: 156.4, unit: 'kg' }; "--" / "" -> null */
function parseQuantity(s: string | undefined): { value: number; unit: string } | null {
	const t = (s ?? '').trim();
	const m = /^(-?\d+(?:[.,]\d+)?)\s*([A-Za-z%]*)$/.exec(t);
	return m ? { value: Number(m[1].replace(',', '.')), unit: m[2].toLowerCase() } : null;
}

const toUtc = (d: Ymd, h: number, min: number, tz: string) =>
	localToUtc(`${d.y}-${pad(d.m)}-${pad(d.d)}T${pad(h)}:${pad(min)}`, tz);

const entry = (
	catalogKey: string,
	measuredAt: Date,
	value: number,
	note?: string
): MetricEntryInput => ({
	catalogKey,
	measuredAt,
	value,
	externalId: `${catalogKey}:${measuredAt.toISOString()}`,
	...(note ? { note } : {})
});

const BOM = String.fromCharCode(0xfeff);

function rows(text: string): string[][] {
	const clean = text.startsWith(BOM) ? text.slice(1) : text;
	return Papa.parse<string[]>(clean, { skipEmptyLines: true }).data;
}

const empty = (): UploadPreview => ({ entries: [], skippedRows: 0, warnings: [] });

// --- weight / body composition ---------------------------------------------------------

const BODY_COLUMNS: Record<string, string> = {
	weight: 'body.weight',
	bmi: 'body.bmi',
	'body fat': 'body.fat_pct',
	'skeletal muscle mass': 'body.muscle_kg',
	'bone mass': 'body.bone_kg',
	'body water': 'body.water_pct'
};
const MASS_KEYS = new Set(['body.weight', 'body.muscle_kg', 'body.bone_kg']);

function parseWeight(data: string[][], tz: string): UploadPreview {
	const out = empty();
	const header = data[0].map((h) => h.trim().toLowerCase());
	const columns = header.map((h) => BODY_COLUMNS[h] ?? null);
	let day: Ymd | null = null;

	for (const row of data.slice(1)) {
		const date = parseLongDate(row[0]);
		if (date) {
			day = date;
			continue;
		}
		const time = parseTime(row[0]);
		if (!day || !time) {
			out.skippedRows++;
			continue;
		}
		const at = toUtc(day, time[0], time[1], tz);
		columns.forEach((key, i) => {
			const q = key ? parseQuantity(row[i]) : null;
			if (!key || !q) return;
			// Garmin follows the account's unit setting; store everything in kg.
			const value = MASS_KEYS.has(key) && q.unit === 'lb' ? q.value * LB_TO_KG : q.value;
			out.entries.push(entry(key, at, Math.round(value * 100) / 100));
		});
	}
	return out;
}

// --- blood pressure (weekly aggregates) -------------------------------------------------

function range(s: string): [number, number] | null {
	const m = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/.exec(s.trim());
	return m ? [Number(m[1]), Number(m[2])] : null;
}

function parseBloodPressure(data: string[][], tz: string): UploadPreview {
	const out = empty();
	let approximated = 0;
	for (const row of data.slice(1)) {
		const [weekText, sysText, diaText, readingsText] = row;
		const end = parseLongDate((weekText ?? '').split(' - ')[1] ?? '');
		const sys = range(sysText ?? '');
		const dia = range(diaText ?? '');
		if (!end || !sys || !dia) {
			out.skippedRows++;
			continue;
		}
		const at = toUtc(end, 12, 0, tz);
		const exact = sys[0] === sys[1] && dia[0] === dia[1];
		if (!exact) approximated++;
		const note = `Garmin weekly range ${sys[0]}–${sys[1]} / ${dia[0]}–${dia[1]}, ${readingsText ?? '?'} readings`;
		out.entries.push(
			entry('bp.systolic', at, Math.round((sys[0] + sys[1]) / 2), exact ? undefined : note),
			entry('bp.diastolic', at, Math.round((dia[0] + dia[1]) / 2), exact ? undefined : note)
		);
	}
	if (approximated) out.warnings.push(`bp_weekly_range:${approximated}`); // resolved to a localized message in the UI
	return out;
}

// --- resting heart rate (weekly) --------------------------------------------------------

function parseRestingHr(data: string[][], tz: string): UploadPreview {
	const out = empty();
	const body = data.slice(1);
	// "11/25/2025" is MM/DD; if a first part exceeds 12 the export is DD/MM.
	const dayFirst = body.some((r) => Number(r[0]?.split('/')[0]) > 12);
	for (const row of body) {
		const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((row[0] ?? '').trim());
		const q = parseQuantity(row[1]);
		if (!m || !q) {
			out.skippedRows++;
			continue;
		}
		const [a, b] = [Number(m[1]), Number(m[2])];
		const ymd: Ymd = { y: Number(m[3]), m: dayFirst ? b : a, d: dayFirst ? a : b };
		out.entries.push(entry('heart.resting_hr', toUtc(ymd, 12, 0, tz), q.value));
	}
	return out;
}

// --- monthly series (VO2 max, endurance score) -------------------------------------------

function parseMonthly(data: string[][], key: string, tz: string): UploadPreview {
	const out = empty();
	for (const row of data) {
		const ym = parseMonthYear(row[0] ?? '');
		const q = parseQuantity([...row].reverse().find((c) => parseQuantity(c) !== null));
		if (!ym || !q) {
			// header lines carry no month; anything else unparseable is counted
			if (row.some((c) => /\d/.test(c))) out.skippedRows++;
			continue;
		}
		out.entries.push(entry(key, toUtc(ym, 12, 0, tz), q.value));
	}
	return out;
}

// --- entry point -------------------------------------------------------------------------

export class UnrecognizedFormatError extends Error {
	constructor() {
		super('unrecognized_format');
	}
}

export function parseGarminCsv(text: string, tz: string): UploadPreview {
	const data = rows(text);
	const head = data
		.slice(0, 2)
		.map((r) => r.join(','))
		.join('\n')
		.toLowerCase();
	if (head.startsWith('time,weight')) return parseWeight(data, tz);
	if (head.startsWith('week,systolic')) return parseBloodPressure(data, tz);
	if (head.includes('resting heart rate')) return parseRestingHr(data, tz);
	if (head.includes('endurance score')) return parseMonthly(data, 'activity.endurance_score', tz);
	if (/vo.? ?max/.test(head)) return parseMonthly(data, 'activity.vo2max', tz);
	throw new UnrecognizedFormatError();
}
