import type { Cookies } from '@sveltejs/kit';

/** Short-lived cookie that ties the OAuth callback to the browser that started it. */
export const OAUTH_COOKIE = 'oauth_state';
const PATH = '/integrations/oauth';

export interface OAuthState {
	state: string;
	provider: string;
	/** Existing integration to reconnect, '' for a new one. */
	id: string;
	label: string;
}

export const redirectUri = (url: URL, provider: string) =>
	`${url.origin}${PATH}/${encodeURIComponent(provider)}/callback`;

export function putState(cookies: Cookies, url: URL, s: OAuthState): void {
	cookies.set(OAUTH_COOKIE, JSON.stringify(s), {
		path: PATH,
		httpOnly: true,
		sameSite: 'lax', // sent on the top-level redirect back from the provider
		secure: url.protocol === 'https:',
		maxAge: 600
	});
}

/** Reads and clears the state; null when missing or malformed. */
export function takeState(cookies: Cookies): OAuthState | null {
	const raw = cookies.get(OAUTH_COOKIE);
	cookies.delete(OAUTH_COOKIE, { path: PATH });
	if (!raw) return null;
	try {
		const s = JSON.parse(raw) as OAuthState;
		return typeof s.state === 'string' && typeof s.provider === 'string' ? s : null;
	} catch {
		return null;
	}
}
