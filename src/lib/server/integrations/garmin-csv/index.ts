import { z } from 'zod';
import type { IntegrationModule } from '../sdk';
import { parseGarminCsv } from './parse';

/** Imports Garmin Connect CSV exports (weight, blood pressure, resting HR, VO2 max, endurance). */
export const garminCsv: IntegrationModule = {
	manifest: {
		id: 'garmin-csv',
		name: 'Garmin Connect (CSV)',
		version: '1.0.0',
		capabilities: ['metrics'],
		auth: { type: 'none' },
		configSchema: z.object({}),
		ruleTypes: [],
		supportsUpload: true
	},
	createProvider: (ctx) => ({
		metrics: {
			parseUpload: (file) => parseGarminCsv(file.text, ctx.timezone)
		}
	})
};
