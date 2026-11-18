import { getModule } from '../integrations/registry';
import type { IntegrationModule, ProviderInstance } from '../integrations/sdk';
import { decryptJson, encryptJson } from '../crypto';
import { getIntegration, updateCredentials, type IntegrationRow } from '../repos/integrations';
import type { UserContext } from '../repos/scope';
import { findUserById } from '../repos/users';

export interface OpenedProvider {
	integration: IntegrationRow;
	mod: IntegrationModule;
	provider: ProviderInstance;
}

/** Loads an integration the caller owns and instantiates its provider with decrypted credentials. */
export async function openProvider(
	ctx: UserContext,
	integrationId: string
): Promise<OpenedProvider | null> {
	const integration = await getIntegration(ctx, integrationId);
	const mod = integration && getModule(integration.providerId);
	if (!integration || !mod) return null;
	const user = await findUserById(ctx.userId);
	const credentials = integration.credentialsEnc
		? decryptJson<Record<string, string>>(integration.credentialsEnc)
		: null;
	const provider = mod.createProvider({
		config: integration.config,
		credentials,
		timezone: user?.timezone ?? 'UTC',
		saveCredentials: (c) => updateCredentials(ctx, integration.id, encryptJson(c))
	});
	return { integration, mod, provider };
}
