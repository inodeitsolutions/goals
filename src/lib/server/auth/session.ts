import { createHash, randomBytes } from 'node:crypto';
import { and, eq, lt, ne } from 'drizzle-orm';
import type { Cookies } from '@sveltejs/kit';
import { db } from '../db';
import { sessions, users } from '../db/schema';

export const SESSION_COOKIE = 'session';
const SESSION_DAYS = 30;
const RENEW_WHEN_LEFT_DAYS = 15;
const DAY_MS = 86_400_000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
	const token = randomBytes(32).toString('base64url');
	const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY_MS);
	await db.insert(sessions).values({ id: hashToken(token), userId, expiresAt });
	return { token, expiresAt };
}

export type SessionUser = {
	id: string;
	email: string;
	locale: string;
	timezone: string;
	weekStart: number;
	/** Minutes per day for tasks (weekday / Saturday+Sunday); null = not set. */
	capacityWeekdayMin: number | null;
	capacityWeekendMin: number | null;
	/** Weather forecast place; coordinates are decimal strings. All null = not set. */
	weatherPlace: string | null;
	weatherLat: string | null;
	weatherLon: string | null;
};

/** Returns the user for a valid token, sliding the expiry forward when it is half used. */
export async function validateSession(
	token: string
): Promise<{ user: SessionUser; renewedUntil: Date | null } | null> {
	const id = hashToken(token);
	const [row] = await db
		.select({
			expiresAt: sessions.expiresAt,
			id: users.id,
			email: users.email,
			locale: users.locale,
			timezone: users.timezone,
			weekStart: users.weekStart,
			capacityWeekdayMin: users.capacityWeekdayMin,
			capacityWeekendMin: users.capacityWeekendMin,
			weatherPlace: users.weatherPlace,
			weatherLat: users.weatherLat,
			weatherLon: users.weatherLon
		})
		.from(sessions)
		.innerJoin(users, eq(users.id, sessions.userId))
		.where(eq(sessions.id, id));
	if (!row) return null;
	if (row.expiresAt.getTime() <= Date.now()) {
		await db.delete(sessions).where(eq(sessions.id, id));
		return null;
	}
	let renewedUntil: Date | null = null;
	if (row.expiresAt.getTime() - Date.now() < RENEW_WHEN_LEFT_DAYS * DAY_MS) {
		renewedUntil = new Date(Date.now() + SESSION_DAYS * DAY_MS);
		await db.update(sessions).set({ expiresAt: renewedUntil }).where(eq(sessions.id, id));
	}
	const user: SessionUser = {
		id: row.id,
		email: row.email,
		locale: row.locale,
		timezone: row.timezone,
		weekStart: row.weekStart,
		capacityWeekdayMin: row.capacityWeekdayMin,
		capacityWeekendMin: row.capacityWeekendMin,
		weatherPlace: row.weatherPlace,
		weatherLat: row.weatherLat,
		weatherLon: row.weatherLon
	};
	return { user, renewedUntil };
}

export async function invalidateSession(token: string): Promise<void> {
	await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
}

export async function purgeExpiredSessions(): Promise<void> {
	await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}

/** Secure cookies in production, except when the public origin is plain http (local testing). */
function cookiesSecure(): boolean {
	if (process.env.NODE_ENV !== 'production' || process.env.INSECURE_COOKIES) return false;
	return !(process.env.ORIGIN ?? '').startsWith('http://');
}

export function setSessionCookie(cookies: Cookies, token: string, expiresAt: Date): void {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: cookiesSecure(),
		expires: expiresAt
	});
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

/** After a password change: sign out everywhere except the current browser. */
export async function invalidateOtherSessions(userId: string, currentToken: string): Promise<void> {
	await db
		.delete(sessions)
		.where(and(eq(sessions.userId, userId), ne(sessions.id, hashToken(currentToken))));
}
