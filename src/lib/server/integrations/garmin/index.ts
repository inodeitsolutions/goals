import { z } from 'zod';
import { addDays, dateIn } from '../../../core/calendar';
import { ProviderAuthError, type IntegrationModule, type MetricEntryInput } from '../sdk';
import { GarminClient } from './client';
import {
	mapRestingHr,
	mapVo2Max,
	mapWeights,
	type ActivitySummary,
	type DailySummaries,
	type WeightRange
} from './map';

/** Range requests are split into windows; some Garmin endpoints cap a request at 31 days. */
const WINDOW_DAYS = 31;
const PAGE = 99;

/**
 * Garmin Connect Personal API (personal key from Garmin Connect -> Settings -> Personal API).
 * Pulls weight/body composition, daily resting HR and VO2 max. Blood pressure and Endurance
 * Score are not offered by this API, so they stay with the CSV import.
 */
export const garmin: IntegrationModule = {
	manifest: {
		id: 'garmin',
		name: 'Garmin Connect (Personal API)',
		version: '1.0.0',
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
						out.push(...mapWeights(weights), ...mapRestingHr(daily, ctx.timezone));
						for (let page = 0; ; page += PAGE) {
							const acts = await c.get<ActivitySummary[]>(
								'/activitylist-service/activities/search/activities',
								{
									startDate: start,
									endDate: end,
									requiredField: 'vO2MaxValue',
									start: page,
									limit: PAGE
								}
							);
							out.push(...mapVo2Max(acts));
							if (!acts || acts.length < PAGE) break;
						}
					}
					return out;
				}
			}
		};
	}
};
