import { redirect } from '@sveltejs/kit';
import { sequence, type Handle, type ServerInit } from '@sveltejs/kit/hooks';
import { config } from './lib/server/config';
import { getTextDirection } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import {
	clearSessionCookie,
	SESSION_COOKIE,
	setSessionCookie,
	validateSession
} from './lib/server/auth/session';

/**
 * Containers set RUN_MIGRATIONS=true so a deploy always starts on the current schema; then the
 * in-process sync scheduler starts (it takes DB leases, so multiple replicas are fine).
 */
export const init: ServerInit = async () => {
	if (config().RUN_MIGRATIONS) {
		const [{ db }, { runMigrations }] = await Promise.all([
			import('./lib/server/db'),
			import('./lib/server/db/migrate')
		]);
		await runMigrations(db);
	}
	(await import('./lib/server/sync/scheduler')).startScheduler();
};

const handleParaglide: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, ({ request, locale }) =>
		resolve(
			{ ...event, request },
			{
				transformPageChunk: ({ html }) =>
					html
						.replace('%paraglide.lang%', locale)
						.replace('%paraglide.dir%', getTextDirection(locale))
			}
		)
	);

const PUBLIC_PATHS = ['/login', '/register', '/api/health', '/manifest.webmanifest'];

const handleAuth: Handle = async ({ event, resolve }) => {
	event.locals.user = null;
	const token = event.cookies.get(SESSION_COOKIE);
	if (token) {
		const result = await validateSession(token);
		if (result) {
			event.locals.user = result.user;
			if (result.renewedUntil) setSessionCookie(event.cookies, token, result.renewedUntil);
		} else {
			clearSessionCookie(event.cookies);
		}
	}
	const path = event.url.pathname;
	const isPublic = PUBLIC_PATHS.some((p) => path === p) || path.startsWith('/_app/');
	if (!event.locals.user && !isPublic) redirect(303, '/login');
	return resolve(event);
};

export const handle: Handle = sequence(handleParaglide, handleAuth);
