/** Weather shown on the Today screen. The forecast source is mapped to these plain shapes. */
export type WeatherKind =
	'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

export interface ForecastHour {
	/** Local wall-clock time, `HH:MM`. */
	time: string;
	temp: number;
	kind: WeatherKind;
	isDay: boolean;
}

export interface Forecast {
	now: { temp: number; feels: number; kind: WeatherKind; isDay: boolean; wind: number };
	/** Today's high and low. */
	high: number;
	low: number;
	/** Highest chance of precipitation today, in percent; null when unknown. */
	rainChance: number | null;
	hours: ForecastHour[];
}

/** WMO weather interpretation code (0-99) -> the handful of conditions the UI draws. */
export function weatherKind(code: number): WeatherKind {
	if (code === 0 || code === 1) return 'clear';
	if (code === 2) return 'partly';
	if (code === 3) return 'cloudy';
	if (code === 45 || code === 48) return 'fog';
	if (code >= 51 && code <= 57) return 'drizzle';
	if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
	if (code >= 95) return 'storm';
	if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
	return 'cloudy';
}

/**
 * Indexes of the hours to show: the first one after `now`, then every `step` hours, `count` in
 * all. `times` are ascending local ISO strings (`YYYY-MM-DDTHH:MM`), comparable as text.
 */
export function upcomingHours(times: string[], now: string, step: number, count: number): number[] {
	const first = times.findIndex((t) => t > now);
	if (first < 0) return [];
	const out: number[] = [];
	for (let i = first; i < times.length && out.length < count; i += step) out.push(i);
	return out;
}
