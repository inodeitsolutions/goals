import { eq, sql } from 'drizzle-orm';
import { hash, verify } from '@node-rs/argon2';
import { db } from '../db';
import { users } from '../db/schema';
import { ensureLocalIntegration } from './integrations';

export type User = typeof users.$inferSelect;

export async function findUserByEmail(email: string): Promise<User | undefined> {
	const [u] = await db.select().from(users).where(eq(users.email, email.trim().toLowerCase()));
	return u;
}

export async function findUserById(id: string): Promise<User | undefined> {
	const [u] = await db.select().from(users).where(eq(users.id, id));
	return u;
}

export async function createUser(input: {
	email: string;
	password: string;
	locale?: string;
	timezone?: string;
}): Promise<User> {
	const passwordHash = await hash(input.password);
	const email = input.email.trim().toLowerCase();
	await db.insert(users).values({
		email,
		passwordHash,
		...(input.locale ? { locale: input.locale } : {}),
		...(input.timezone ? { timezone: input.timezone } : {})
	});
	const user = (await findUserByEmail(email))!;
	await ensureLocalIntegration({ userId: user.id });
	return user;
}

export async function verifyPassword(user: User, password: string): Promise<boolean> {
	return verify(user.passwordHash, password);
}

export async function countUsers(): Promise<number> {
	const rows = await db.select({ id: users.id }).from(users).limit(1);
	return rows.length;
}

export async function updateUserSettings(
	ctx: { userId: string },
	patch: {
		locale: string;
		timezone: string;
		weekStart: number;
		capacityWeekdayMin: number | null;
		capacityWeekendMin: number | null;
	}
): Promise<void> {
	await db.update(users).set(patch).where(eq(users.id, ctx.userId));
}

/** Sets or clears (null) the place used for the weather forecast. */
export async function setWeatherPlace(
	ctx: { userId: string },
	place: { label: string; lat: number; lon: number } | null
): Promise<void> {
	await db
		.update(users)
		.set({
			weatherPlace: place?.label ?? null,
			weatherLat: place ? place.lat.toFixed(2) : null,
			weatherLon: place ? place.lon.toFixed(2) : null
		})
		.where(eq(users.id, ctx.userId));
}

export async function pingDb(): Promise<void> {
	await db.execute(sql`SELECT 1`);
}

export async function setPassword(ctx: { userId: string }, newPassword: string): Promise<void> {
	await db
		.update(users)
		.set({ passwordHash: await hash(newPassword) })
		.where(eq(users.id, ctx.userId));
}
