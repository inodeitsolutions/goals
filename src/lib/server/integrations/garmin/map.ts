import { localToUtc } from '../../time';
import type { MetricEntryInput } from '../sdk';

// Only the fields we read; everything else in Garmin's DTOs is ignored.
export interface WeightMetric {
	timestampGMT?: string | number | null;
	date?: string | number | null;
	weight?: number | null;
	bmi?: number | null;
	bodyFat?: number | null;
	bodyWater?: number | null;
	boneMass?: number | null;
	muscleMass?: number | null;
}
export interface WeightRange {
	dailyWeightSummaries?: { allWeightMetrics?: WeightMetric[] | null }[] | null;
}
export interface DailySummaries {
	data?: { calendarDate?: string | null; heartRate?: { restingValue?: number | null } | null }[];
}
export interface ActivitySummary {
	activityId?: number;
	startTimeGMT?: string | null;
	vO2MaxValue?: number | null;
}

const entry = (catalogKey: string, measuredAt: Date, value: number): MetricEntryInput => ({
	catalogKey,
	measuredAt,
	value: Math.round(value * 100) / 100,
	externalId: `${catalogKey}:${measuredAt.toISOString()}`
});

const valid = (v: number | null | undefined): v is number =>
	typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Garmin instants come as epoch ms, ISO with `+0000`, or `yyyy-MM-dd HH:mm:ss` in UTC. */
export function parseGmt(v: string | number | null | undefined): Date | null {
	if (typeof v === 'number') return new Date(v);
	if (!v) return null;
	let s = v.trim().replace(' ', 'T');
	s = s.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
	if (!/(Z|[+-]\d{2}:\d{2})$/.test(s)) s += 'Z';
	const d = new Date(s);
	return Number.isNaN(d.getTime()) ? null : d;
}

// The docs say kilograms, but the weight service has historically answered in grams; a person
// does not weigh 500 kg and a skeleton not 200 kg, so larger numbers are grams.
const kg = (v: number, gramsAbove: number) => (v > gramsAbove ? v / 1000 : v);

export function mapWeights(res: WeightRange | null): MetricEntryInput[] {
	const out: MetricEntryInput[] = [];
	for (const day of res?.dailyWeightSummaries ?? []) {
		for (const w of day.allWeightMetrics ?? []) {
			const at = parseGmt(w.timestampGMT ?? w.date);
			if (!at) continue;
			if (valid(w.weight)) out.push(entry('body.weight', at, kg(w.weight, 500)));
			if (valid(w.bmi)) out.push(entry('body.bmi', at, w.bmi));
			if (valid(w.bodyFat)) out.push(entry('body.fat_pct', at, w.bodyFat));
			if (valid(w.bodyWater)) out.push(entry('body.water_pct', at, w.bodyWater));
			if (valid(w.muscleMass)) out.push(entry('body.muscle_kg', at, kg(w.muscleMass, 200)));
			if (valid(w.boneMass)) out.push(entry('body.bone_kg', at, kg(w.boneMass, 200)));
		}
	}
	return out;
}

/** Daily resting HR, stored at local noon like the CSV import so both line up on a chart. */
export function mapRestingHr(res: DailySummaries | null, timezone: string): MetricEntryInput[] {
	return (res?.data ?? []).flatMap((d) => {
		const v = d.heartRate?.restingValue;
		if (!d.calendarDate || !valid(v)) return [];
		return [entry('heart.resting_hr', localToUtc(`${d.calendarDate}T12:00`, timezone), v)];
	});
}

/** Garmin's VO2 max estimate as recorded on each activity that produced one. */
export function mapVo2Max(list: ActivitySummary[] | null): MetricEntryInput[] {
	return (list ?? []).flatMap((a) => {
		const at = parseGmt(a.startTimeGMT);
		return at && valid(a.vO2MaxValue) ? [entry('activity.vo2max', at, a.vO2MaxValue)] : [];
	});
}
