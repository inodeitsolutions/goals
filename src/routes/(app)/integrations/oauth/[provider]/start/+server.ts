import { randomBytes } from 'node:crypto';
import { error, redirect } from '@sveltejs/kit';
import { getModule } from '../../../../../../lib/server/integrations/registry';
import { putState, redirectUri } from '../../../../../../lib/server/oauth';
import type { RequestHandler } from './$types';

/** Sends the user to the provider's consent page (new account, or `?id=` to reconnect). */
export const GET: RequestHandler = ({ params, url, cookies }) => {
	const mod = getModule(params.provider);
	const oauth = mod?.manifest.auth.type === 'oauth2' ? mod.manifest.oauth : undefined;
	if (!mod || !oauth?.configured()) error(404);
	const state = randomBytes(24).toString('base64url');
	const label = (url.searchParams.get('label') ?? '').trim().slice(0, 255) || mod.manifest.name;
	putState(cookies, url, {
		state,
		provider: mod.manifest.id,
		id: url.searchParams.get('id') ?? '',
		label
	});
	// The consent page lives on the provider's domain.
	redirect(303, oauth.authorizeUrl({ redirectUri: redirectUri(url, mod.manifest.id), state }), {
		external: true
	});
};
