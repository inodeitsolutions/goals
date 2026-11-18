import { and, eq, ne, sql } from 'drizzle-orm';
import { db } from '../db';
import { integrations, syncRuns } from '../db/schema';
import { NotFoundError, owned, withOwner, type UserContext } from './scope';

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

export async function createIntegration(
	ctx: UserContext,
	input: {
		providerId: string;
		label: string;
		authType: string;
		config?: Record<string, unknown>;
		credentialsEnc?: string;
		/** 0 = never scheduled (manual / file based) */
		syncIntervalMin?: number;
	}
): Promise<string> {
	const interval = input.syncIntervalMin ?? 0;
	const [res] = await db
		.insert(integrations)
		.values(
			withOwner(ctx, {
				...input,
				config: input.config ?? {},
				syncIntervalMin: interval,
				// due immediately, so the scheduler picks the first sync up even if the request dies
				nextSyncAt: interval > 0 ? new Date() : null
			})
		)
		.$returningId();
	return res.id;
}

/** The built-in local integration cannot be removed (manual entries hang on it). */
export async function deleteIntegration(ctx: UserContext, id: string): Promise<void> {
	await db
		.delete(integrations)
		.where(
			owned(
				ctx,
				integrations,
				and(eq(integrations.id, id), ne(integrations.providerId, LOCAL_PROVIDER_ID))
			)
		);
}

/** Records one import/sync attempt and mirrors the outcome on the integration row. */
export async function recordSyncRun(
	ctx: UserContext,
	integrationId: string,
	run: { startedAt: Date; ok: boolean; stats?: Record<string, number>; error?: string }
): Promise<void> {
	if (!(await getIntegration(ctx, integrationId))) throw new NotFoundError('integration');
	const finishedAt = new Date();
	await db.insert(syncRuns).values(
		withOwner(ctx, {
			integrationId,
			startedAt: run.startedAt,
			finishedAt,
			status: run.ok ? 'ok' : 'error',
			stats: run.stats ?? null,
			error: run.error ?? null
		})
	);
	await db
		.update(integrations)
		.set(
			run.ok
				? { lastSyncAt: finishedAt, lastError: null, failureCount: 0 }
				: { lastError: run.error ?? 'error', failureCount: sql`${integrations.failureCount} + 1` }
		)
		.where(owned(ctx, integrations, eq(integrations.id, integrationId)));
}

export async function setSyncState(
	ctx: UserContext,
	id: string,
	state: { syncCursor?: string | null; nextSyncAt?: Date | null; enabled?: boolean }
): Promise<void> {
	await db
		.update(integrations)
		.set(state)
		.where(owned(ctx, integrations, eq(integrations.id, id)));
}

export async function saveCredentials(
	ctx: UserContext,
	id: string,
	credentialsEnc: string
): Promise<void> {
	await db
		.update(integrations)
		.set({ credentialsEnc, lastError: null, failureCount: 0, enabled: true })
		.where(owned(ctx, integrations, eq(integrations.id, id)));
}

/** Replaces stored credentials without touching sync state (token refresh during a sync). */
export async function updateCredentials(
	ctx: UserContext,
	id: string,
	credentialsEnc: string
): Promise<void> {
	await db
		.update(integrations)
		.set({ credentialsEnc })
		.where(owned(ctx, integrations, eq(integrations.id, id)));
}
