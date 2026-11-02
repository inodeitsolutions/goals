import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { integrations } from '../db/schema';
import { owned, withOwner, type UserContext } from './scope';

export const LOCAL_PROVIDER_ID = 'local';

export type IntegrationRow = typeof integrations.$inferSelect;

/** Every user has exactly one built-in "local" integration for manual entries. */
export async function ensureLocalIntegration(ctx: UserContext): Promise<IntegrationRow> {
	const existing = await getLocalIntegration(ctx);
	if (existing) return existing;
	await db.insert(integrations).values(
		withOwner(ctx, {
			providerId: LOCAL_PROVIDER_ID,
			label: 'Local',
			authType: 'none',
			config: {},
			syncIntervalMin: 0
		})
	);
	return (await getLocalIntegration(ctx))!;
}

export async function getLocalIntegration(ctx: UserContext): Promise<IntegrationRow | undefined> {
	const [row] = await db
		.select()
		.from(integrations)
		.where(owned(ctx, integrations, eq(integrations.providerId, LOCAL_PROVIDER_ID)));
	return row;
}

export async function listIntegrations(ctx: UserContext): Promise<IntegrationRow[]> {
	return db.select().from(integrations).where(owned(ctx, integrations));
}

export async function getIntegration(
	ctx: UserContext,
	id: string
): Promise<IntegrationRow | undefined> {
	const [row] = await db
		.select()
		.from(integrations)
		.where(and(owned(ctx, integrations), eq(integrations.id, id)));
	return row;
}
