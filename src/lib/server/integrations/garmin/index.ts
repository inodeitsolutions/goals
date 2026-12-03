import { z } from 'zod';
import { addDays, dateIn } from '../../../core/calendar';
import { ProviderAuthError, type IntegrationModule, type MetricEntryInput } from '../sdk';
import { GarminClient } from './client';
import {
	mapDaily,
	mapHrv,
	mapSleep,
	mapVo2Max,
	mapWeights,
	type DailySummaries,
	type HrvSummaries,
	type MaxMet,
	type SleepSummary,
	type WeightRange
} from './map';

/** Range requests are split into windows; the sleep endpoint caps a request at 31 days. */
const WINDOW_DAYS = 28;

/**
 * Garmin Connect Personal API (personal key from Garmin Connect -> Settings -> Personal API).
 * Pulls weight/body composition, the daily summary (resting HR, steps, active calories,
 * intensity minutes, stress, Body Battery, respiration, SpO2), HRV, sleep and VO2 max. Blood
 * pressure and Endurance Score are not offered by this API, so they stay with the CSV import.
 */
export const garmin: IntegrationModule = {
	manifest: {
		id: 'garmin',
		name: 'Garmin Connect (Personal API)',
		version: '1.1.0',
		capabilities: ['metrics'],
		auth: { type: 'api_token' },
		configSchema: z.object({}),
		ruleTypes: [],
		syncIntervalMin: 120
	},
	createProvider: (ctx) => {
		const key = ctx.credentials?.token;
		const client = () => {
			if (!key) throw new ProviderAuthError('missing key');
			return new GarminClient(key);
		};
		return {
			verify: async () => client().authenticate(),
			metrics: {
				fetchEntries: async ({ from, to }) => {
					const c = client();
					const first = dateIn(ctx.timezone, from);
					const last = dateIn(ctx.timezone, to);
					const out: MetricEntryInput[] = [];
					for (let start = first; start <= last; start = addDays(start, WINDOW_DAYS)) {
						const end = [addDays(start, WINDOW_DAYS - 1), last].sort()[0];
						const weights = await c.get<WeightRange>(
							`/weight-service/weight/range/${start}/${end}`,
							{ includeAll: 'true' }
						);
						const daily = await c.get<DailySummaries>('/usersummary-service/v2/dailysummaries', {
							startDate: start,
							endDate: end
						});
						const hrv = await c.get<HrvSummaries>(`/hrv-service/hrv/daily/${start}/${end}`);
						const sleep = await c.get<SleepSummary[]>(
							'/sleep-service/sleep/dailySleepSummariesByDate',
							{ startDate: start, endDate: end }
						);
						const vo2 = await c.get<MaxMet[]>(
							`/metrics-service/metrics/maxmet/daily/${start}/${end}`
						);
						out.push(
							...mapWeights(weights),
							...mapDaily(daily, ctx.timezone),
							...mapHrv(hrv, ctx.timezone),
							...mapSleep(sleep, ctx.timezone),
							...mapVo2Max(vo2, ctx.timezone)
						);
					}
					return out;
				}
			}
		};
	}
};
