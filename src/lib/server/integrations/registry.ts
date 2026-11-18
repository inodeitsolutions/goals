import { config } from '../config';
import { example } from './example';
import { garmin } from './garmin';
import { garminCsv } from './garmin-csv';
import { googleCalendar } from './google-calendar';
import { local } from './local';
import { todoist } from './todoist';
import type { IntegrationModule, PublicManifest } from './sdk';

/**
 * THE single registration point. Adding an integration = new folder + one line here.
 * The core never imports a concrete integration, only this registry.
 */
function allModules(): IntegrationModule[] {
	const mods: IntegrationModule[] = [local, garminCsv, garmin, todoist, googleCalendar];
	if (config().ENABLE_EXAMPLE_INTEGRATION) mods.push(example);
	return mods;
}

export function listModules(): IntegrationModule[] {
	return allModules();
}

export function getModule(id: string): IntegrationModule | undefined {
	return allModules().find((m) => m.manifest.id === id);
}

export function toPublicManifest(mod: IntegrationModule): PublicManifest {
	const m = mod.manifest;
	return {
		id: m.id,
		name: m.name,
		version: m.version,
		capabilities: m.capabilities,
		authType: m.auth.type,
		taskFeatures: m.taskFeatures ?? {
			create: false,
			complete: false,
			reschedule: false,
			estimate: false
		},
		ruleTypes: m.ruleTypes.map((r) => ({ id: r.id, input: r.input })),
		canUpload: m.supportsUpload ?? false
	};
}
