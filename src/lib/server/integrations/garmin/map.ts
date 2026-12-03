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
/** One day of `/usersummary-service/v2/dailysummaries` (UserDailySummaryV2DTO). */
export interface DailySummary {
	calendarDate?: string | null;
	heartRate?: { restingValue?: number | null } | null;
	movement?: { steps?: { value?: number | null } | null } | null;
	calories?: { burnedActive?: number | null } | null;
	intensityMinutes?: { moderate?: number | null; vigorous?: number | null } | null;
	stress?: { avgLevel?: number | null } | null;
	bodyBattery?: { minValue?: number | null; maxValue?: number | null } | null;
	respiration?: { avgValue?: number | null } | null;
	pulseOx?: { avgValue?: number | null } | null;
}
export interface DailySummaries {
	data?: DailySummary[] | null;
}
export interface HrvSummaries {
	hrvSummaries?: { calendarDate?: string | null; lastNightAvg?: number | null }[] | null;
}
export interface SleepSummary {
	calendarDate?: string | null;
	sleepTimeSeconds?: number | null;
	sleepScores?: Record<string, { value?: number | null } | null> | null;
}
interface Vo2Max {
	calendarDate?: string | null;
	vo2MaxPreciseValue?: number | null;
	vo2MaxValue?: number | null;
}
export interface MaxMet {
	generic?: Vo2Max | null;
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

/** Daily values are stored at local noon like the CSV import so both line up on a chart. */
const daily = (
	catalogKey: string,
	day: string | null | undefined,
	value: number | null | undefined,
	timezone: string
): MetricEntryInput[] =>
	day && valid(value) ? [entry(catalogKey, localToUtc(`${day}T12:00`, timezone), value)] : [];

/** Everything the daily summary carries: resting HR, steps, calories, stress, Body Battery... */
export function mapDaily(res: DailySummaries | null, timezone: string): MetricEntryInput[] {
	return (res?.data ?? []).flatMap((d) => {
		const day = d.calendarDate;
		const im = d.intensityMinutes;
		// Garmin counts a vigorous minute twice, as in the weekly goal shown in Connect.
		const intensity = im ? (im.moderate ?? 0) + 2 * (im.vigorous ?? 0) : null;
		return [
			...daily('heart.resting_hr', day, d.heartRate?.restingValue, timezone),
			...daily('activity.steps', day, d.movement?.steps?.value, timezone),
			...daily('activity.active_kcal', day, d.calories?.burnedActive, timezone),
			...daily('activity.intensity_min', day, intensity, timezone),
			...daily('wellness.stress', day, d.stress?.avgLevel, timezone),
			...daily('wellness.body_battery_max', day, d.bodyBattery?.maxValue, timezone),
			...daily('wellness.body_battery_min', day, d.bodyBattery?.minValue, timezone),
			...daily('wellness.respiration', day, d.respiration?.avgValue, timezone),
			...daily('wellness.spo2', day, d.pulseOx?.avgValue, timezone)
		];
	});
}

/** Overnight HRV average per day. */
export function mapHrv(res: HrvSummaries | null, timezone: string): MetricEntryInput[] {
	return (res?.hrvSummaries ?? []).flatMap((h) =>
		daily('heart.hrv', h.calendarDate, h.lastNightAvg, timezone)
	);
}

/** Sleep duration (naps excluded) and the overall sleep score. */
export function mapSleep(list: SleepSummary[] | null, timezone: string): MetricEntryInput[] {
	return (list ?? []).flatMap((s) => [
		...daily(
			'sleep.hours',
			s.calendarDate,
			valid(s.sleepTimeSeconds) ? s.sleepTimeSeconds / 3600 : null,
			timezone
		),
		...daily('sleep.score', s.calendarDate, s.sleepScores?.overall?.value, timezone)
	]);
}

/** Garmin's daily VO2 max (the general one; cycling and rowing estimates are ignored). */
export function mapVo2Max(list: MaxMet[] | null, timezone: string): MetricEntryInput[] {
	return (list ?? []).flatMap((m) =>
		daily(
			'activity.vo2max',
			m.generic?.calendarDate,
			m.generic?.vo2MaxPreciseValue ?? m.generic?.vo2MaxValue,
			timezone
		)
	);
}
