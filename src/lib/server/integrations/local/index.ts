import { z } from 'zod';
import type { IntegrationModule } from '../sdk';

/**
 * Built-in provider for manual entries. It owns no remote objects: metric entries and tasks the
 * user types in are stored with this integration's id, so manual and synced data share one flow.
 */
export const local: IntegrationModule = {
	manifest: {
		id: 'local',
		name: 'Local',
		version: '1.0.0',
		capabilities: ['tasks', 'metrics'],
		auth: { type: 'none' },
		configSchema: z.object({}),
		ruleTypes: []
	},
	createProvider: () => ({})
};
