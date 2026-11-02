import type { Cookies } from '@sveltejs/kit';
import { createSession, setSessionCookie } from './session';

export const LOCALE_COOKIE = 'PARAGLIDE_LOCALE';

export async function startSession(cookies: Cookies, user: { id: string; locale: string }) {
	const { token, expiresAt } = await createSession(user.id);
	setSessionCookie(cookies, token, expiresAt);
	setLocaleCookie(cookies, user.locale);
}

export function setLocaleCookie(cookies: Cookies, locale: string) {
	cookies.set(LOCALE_COOKIE, locale, {
		path: '/',
		maxAge: 60 * 60 * 24 * 400,
		sameSite: 'lax',
		httpOnly: false
	});
}
