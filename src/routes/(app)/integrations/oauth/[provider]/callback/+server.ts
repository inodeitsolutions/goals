import { timingSafeEqual } from 'node:crypto';
import { redirect } from '@sveltejs/kit';
import { encryptJson } from '../../../../../../lib/server/crypto';
import { getModule } from '../../../../../../lib/server/integrations/registry';
import { redirectUri, takeState } from '../../../../../../lib/server/oauth';
import {
	createIntegration,
	getIntegration,
	saveCredentials,
	setSyncState
} from '../../../../../../lib/server/repos/integrations';
import { syncIntegration } from '../../../../../../lib/server/sync/runner';
import type { RequestHandler } from './$types';

const same = (a: string, b: string) =>
	a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** The provider redirects here with a code; the code becomes stored (encrypted) credentials. */
export const GET: RequestHandler = async ({ params, url, cookies, locals }) => {
	const ctx = { userId: locals.user!.id };
	const saved = takeState(cookies);
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state') ?? '';
	const mod = getModule(params.provider);
	const oauth = mod?.manifest.oauth;
	if (
		!saved ||
		!code ||
		!mod ||
		!oauth ||
		saved.provider !== mod.manifest.id ||
		!same(saved.state, state)
	)
		redirect(303, '/integrations?oauth=failed');

	let credentials: Record<string, string>;
	try {
		credentials = await oauth.exchangeCode({
			code,
			redirectUri: redirectUri(url, mod.manifest.id),
			timezone: locals.user!.timezone
		});
	} catch {
		// Provider error bodies are never shown or stored.
		redirect(303, '/integrations?oauth=failed');
	}

	const existing = saved.id ? await getIntegration(ctx, saved.id) : undefined;
	let id: string;
	if (existing && existing.providerId === mod.manifest.id) {
		await saveCredentials(ctx, existing.id, encryptJson(credentials));
		await setSyncState(ctx, existing.id, { nextSyncAt: new Date() });
		id = existing.id;
	} else {
		id = await createIntegration(ctx, {
			providerId: mod.manifest.id,
			label: saved.label,
			authType: 'oauth2',
			credentialsEnc: encryptJson(credentials),
			syncIntervalMin: mod.manifest.syncIntervalMin ?? 15
		});
	}
	void syncIntegration(ctx, id).catch(() => undefined);
	redirect(303, '/integrations?oauth=connected');
};
