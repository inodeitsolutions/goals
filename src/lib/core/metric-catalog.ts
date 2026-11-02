import type { Direction, MetricKind } from './types';

export interface CatalogMetric {
	key: string;
	/** Message key suffix, resolved by the UI via i18n (`metric_<key with dots as underscores>`). */
	unit: string;
	decimals: number;
	kind: MetricKind;
	direction: Direction;
	group?: 'bp';
}

/**
 * Static catalog of metrics a Garmin watch/scale (and manual entry) can supply.
 * Contains no user data; users instantiate entries into their own `metrics` rows.
 */
export const METRIC_CATALOG: readonly CatalogMetric[] = [
	// Body
	{ key: 'body.weight', unit: 'kg', decimals: 1, kind: 'point', direction: 'down' },
	{ key: 'body.fat_pct', unit: '%', decimals: 1, kind: 'point', direction: 'down' },
	{ key: 'body.bmi', unit: '', decimals: 1, kind: 'point', direction: 'down' },
	{ key: 'body.muscle_kg', unit: 'kg', decimals: 1, kind: 'point', direction: 'up' },
	{ key: 'body.water_pct', unit: '%', decimals: 1, kind: 'point', direction: 'up' },
	{ key: 'body.bone_kg', unit: 'kg', decimals: 1, kind: 'point', direction: 'up' },
	{ key: 'body.waist_cm', unit: 'cm', decimals: 1, kind: 'point', direction: 'down' },
	// Blood pressure (one group, two required + pulse)
	{ key: 'bp.systolic', unit: 'mmHg', decimals: 0, kind: 'point', direction: 'down', group: 'bp' },
	{ key: 'bp.diastolic', unit: 'mmHg', decimals: 0, kind: 'point', direction: 'down', group: 'bp' },
	{ key: 'bp.pulse', unit: 'bpm', decimals: 0, kind: 'point', direction: 'down', group: 'bp' },
	// Heart
	{ key: 'heart.resting_hr', unit: 'bpm', decimals: 0, kind: 'daily', direction: 'down' },
	{ key: 'heart.hrv', unit: 'ms', decimals: 0, kind: 'daily', direction: 'up' },
	// Sleep
	{ key: 'sleep.hours', unit: 'h', decimals: 1, kind: 'daily', direction: 'up' },
	{ key: 'sleep.score', unit: '', decimals: 0, kind: 'daily', direction: 'up' },
	// Activity
	{ key: 'activity.steps', unit: '', decimals: 0, kind: 'daily', direction: 'up' },
	{ key: 'activity.intensity_min', unit: 'min', decimals: 0, kind: 'daily', direction: 'up' },
	{ key: 'activity.active_kcal', unit: 'kcal', decimals: 0, kind: 'daily', direction: 'up' },
	{ key: 'activity.vo2max', unit: 'ml/kg/min', decimals: 1, kind: 'daily', direction: 'up' },
	{ key: 'activity.endurance_score', unit: '', decimals: 0, kind: 'daily', direction: 'up' },
	{ key: 'activity.workouts_week', unit: '', decimals: 0, kind: 'daily', direction: 'up' },
	// Wellness
	{ key: 'wellness.stress', unit: '', decimals: 0, kind: 'daily', direction: 'down' },
	{ key: 'wellness.body_battery_max', unit: '', decimals: 0, kind: 'daily', direction: 'up' },
	{ key: 'wellness.body_battery_min', unit: '', decimals: 0, kind: 'daily', direction: 'up' },
	{ key: 'wellness.spo2', unit: '%', decimals: 0, kind: 'daily', direction: 'up' },
	{ key: 'wellness.respiration', unit: 'brpm', decimals: 1, kind: 'daily', direction: 'down' }
];

const byKey = new Map(METRIC_CATALOG.map((m) => [m.key, m]));

export function catalogEntry(key: string): CatalogMetric | undefined {
	return byKey.get(key);
}

export function catalogMessageKey(key: string): string {
	return `metric_${key.replace(/\./g, '_')}`;
}
