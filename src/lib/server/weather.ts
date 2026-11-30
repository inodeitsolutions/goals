import { z } from 'zod';
import { upcomingHours, weatherKind, type Forecast } from '../core/weather';
import { config } from './config';

/**
 * Weather forecast and place search from Open-Meteo (free, no key). Only coordinates rounded to
 * 0.01 degrees and the time zone leave the server. Failures never throw: the widget is optional.
 */
const TTL_MS = 30 * 60_000;
const STALE_MS = 6 * 60 * 60_000;
const TIMEOUT_MS = 2500;
const MAX_CACHED = 500;

const num = z.number();
const forecastSchema = z.object({
	current: z.object({
		time: z.string(),
		temperature_2m: num,
		apparent_temperature: num,
		weather_code: num,
		is_day: num,
		wind_speed_10m: num
	}),
	hourly: z.object({
		time: z.array(z.string()),
		temperature_2m: z.array(num),
		weather_code: z.array(num),
		is_day: z.array(num)
	}),
	daily: z.object({
		temperature_2m_max: z.array(num).min(1),
		temperature_2m_min: z.array(num).min(1),
		precipitation_probability_max: z.array(num.nullable())
	})
});

/** Maps the provider response to the UI shape; null when it is not what we expect. */
export function parseForecast(json: unknown): Forecast | null {
	const r = forecastSchema.safeParse(json);
	if (!r.success) return null;
	const { current, hourly, daily } = r.data;
	return {
		now: {
			temp: current.temperature_2m,
			feels: current.apparent_temperature,
			kind: weatherKind(current.weather_code),
			isDay: current.is_day === 1,
			wind: current.wind_speed_10m
		},
		high: daily.temperature_2m_max[0],
		low: daily.temperature_2m_min[0],
		rainChance: daily.precipitation_probability_max[0] ?? null,
		hours: upcomingHours(hourly.time, current.time, 3, 6).flatMap((i) =>
			hourly.temperature_2m[i] === undefined || hourly.weather_code[i] === undefined
				? []
				: [
						{
							time: hourly.time[i].slice(11, 16),
							temp: hourly.temperature_2m[i],
							kind: weatherKind(hourly.weather_code[i]),
							isDay: hourly.is_day[i] === 1
						}
					]
		)
	};
}

const cache = new Map<string, { at: number; data: Forecast }>();

type Fetch = typeof fetch;

async function getJson(url: URL, fetchFn: Fetch): Promise<unknown> {
	const res = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (!res.ok) throw new Error(`weather request failed: ${res.status}`);
	return res.json();
}

/**
 * Today's forecast for a place, cached for 30 minutes per place. On a failed request the last
 * forecast is reused for up to 6 hours; otherwise null.
 */
export async function getForecast(
	place: { lat: string; lon: string; timezone: string },
	{ fetchFn = fetch, now = Date.now() }: { fetchFn?: Fetch; now?: number } = {}
): Promise<Forecast | null> {
	const key = `${place.lat},${place.lon},${place.timezone}`;
	const hit = cache.get(key);
	if (hit && now - hit.at < TTL_MS) return hit.data;

	const url = new URL(config().WEATHER_API_URL);
	url.search = new URLSearchParams({
		latitude: place.lat,
		longitude: place.lon,
		timezone: place.timezone,
		forecast_days: '2',
		current: 'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m',
		hourly: 'temperature_2m,weather_code,is_day',
		daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max'
	}).toString();
	try {
		const data = parseForecast(await getJson(url, fetchFn));
		if (!data) throw new Error('unexpected weather response');
		if (cache.size >= MAX_CACHED) cache.clear();
		cache.set(key, { at: now, data });
		return data;
	} catch {
		return hit && now - hit.at < STALE_MS ? hit.data : null;
	}
}

const placesSchema = z.object({
	results: z
		.array(
			z.object({
				name: z.string(),
				latitude: num,
				longitude: num,
				country: z.string().optional(),
				admin1: z.string().optional()
			})
		)
		.optional()
});

// The place search answers Serbian queries partly in Cyrillic; the app's Serbian is Latin.
const CYRILLIC: Record<string, string> = {
	а: 'a',
	б: 'b',
	в: 'v',
	г: 'g',
	д: 'd',
	ђ: 'đ',
	е: 'e',
	ж: 'ž',
	з: 'z',
	и: 'i',
	ј: 'j',
	к: 'k',
	л: 'l',
	љ: 'lj',
	м: 'm',
	н: 'n',
	њ: 'nj',
	о: 'o',
	п: 'p',
	р: 'r',
	с: 's',
	т: 't',
	ћ: 'ć',
	у: 'u',
	ф: 'f',
	х: 'h',
	ц: 'c',
	ч: 'č',
	џ: 'dž',
	ш: 'š'
};

/** Serbian Cyrillic -> Latin; other characters pass through. */
export function toLatin(text: string): string {
	return text.replace(/[\u0400-\u04FF]/g, (ch) => {
		const lower = ch.toLowerCase();
		const latin = CYRILLIC[lower];
		if (latin === undefined) return ch;
		return ch === lower ? latin : latin[0].toUpperCase() + latin.slice(1);
	});
}

export interface Place {
	/** "City, Region, Country" as shown to the user. */
	label: string;
	lat: number;
	lon: number;
}

/** Up to five places matching a name; null when the search itself failed. */
export async function searchPlaces(
	query: string,
	language: string,
	fetchFn: Fetch = fetch
): Promise<Place[] | null> {
	const url = new URL(config().GEOCODING_API_URL);
	url.search = new URLSearchParams({
		name: query,
		count: '5',
		language,
		format: 'json'
	}).toString();
	try {
		const r = placesSchema.parse(await getJson(url, fetchFn));
		return (r.results ?? []).map((p) => ({
			label: toLatin(
				[p.name, p.admin1 !== p.name ? p.admin1 : undefined, p.country].filter(Boolean).join(', ')
			).slice(0, 120),
			lat: Math.round(p.latitude * 100) / 100,
			lon: Math.round(p.longitude * 100) / 100
		}));
	} catch {
		return null;
	}
}

/** Test hook: forget cached forecasts. */
export const clearForecastCache = () => cache.clear();
