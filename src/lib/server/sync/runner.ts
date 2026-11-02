import { decryptJson } from '../crypto';
import { getModule } from '../integrations/registry';
import { ProviderAuthError, ProviderRateLimitError } from '../integrations/sdk';
import { getIntegration, recordSyncRun, setSyncState } from '../repos/integrations';
import type { UserContext } from '../repos/scope';
import {
	deleteContainers,
	softDeleteOpenTasksNotIn,
	softDeleteTasks,
	upsertContainers,
	upsertTasks
} from '../repos/tasks';
import { findUserById } from '../repos/users';
import { rebuildLinks } from '../services/links';
import { backoffMs } from './backoff';
import { acquireLease, releaseLease } from './lease';

export type SyncOutcome = 'ok' | 'busy' | 'error' | 'unsupported';

const MIN = 60_000;

/**
 * Syncs one integration: lease -> provider.syncTasks(cursor) -> upsert tasks/containers via
 * external_refs -> soft-delete -> rebuild goal links -> log. Shared by the scheduler and the
 * manual "sync now" button. Failures schedule the next attempt (backoff / rate limit / auth).
 */
export async function syncIntegration(
	ctx: UserContext,
	integrationId: string
): Promise<SyncOutcome> {
	if (!(await acquireLease(ctx.userId, integrationId))) return 'busy';
	const startedAt = new Date();
	try {
		const integration = await getIntegration(ctx, integrationId);
		const mod = integration && getModule(integration.providerId);
		if (!integration || !mod) return 'unsupported';

		const user = await findUserById(ctx.userId);
		const credentials = integration.credentialsEnc
			? decryptJson<Record<string, string>>(integration.credentialsEnc)
			: null;
		const provider = mod.createProvider({
			config: integration.config,
			credentials,
			timezone: user?.timezone ?? 'UTC'
		});
		if (!provider.tasks) return 'unsupported';

		try {
			const result = await provider.tasks.syncTasks(integration.syncCursor);
			const written = await upsertTasks(ctx, integration.id, result.upserts);
			const removed = await softDeleteTasks(ctx, integration.id, result.deletedExternalIds);
			const swept = result.fullSnapshot
				? await softDeleteOpenTasksNotIn(
						ctx,
						integration.id,
						new Set(result.upserts.map((t) => t.externalId))
					)
				: 0;
			await upsertContainers(ctx, integration.id, result.containers);
			await deleteContainers(ctx, integration.id, result.deletedContainers);
			const links = await rebuildLinks(ctx, integration.id);

			const every = integration.syncIntervalMin * MIN;
			await setSyncState(ctx, integration.id, {
				syncCursor: result.nextCursor,
				nextSyncAt: every > 0 ? new Date(Date.now() + every) : null
			});
			await recordSyncRun(ctx, integration.id, {
				startedAt,
				ok: true,
				stats: { ...written, removed: removed + swept, links }
			});
			return 'ok';
		} catch (e) {
			await handleFailure(ctx, integration.id, integration.failureCount, startedAt, e);
			return 'error';
		}
	} finally {
		await releaseLease(ctx.userId, integrationId);
	}
}

async function handleFailure(
	ctx: UserContext,
	id: string,
	failuresSoFar: number,
	startedAt: Date,
	e: unknown
) {
	let nextSyncAt: Date | null;
	let message: string;
	if (e instanceof ProviderAuthError) {
		// Retrying a rejected token only gets the account blocked; wait for new credentials.
		nextSyncAt = null;
		message = 'auth';
	} else if (e instanceof ProviderRateLimitError) {
		nextSyncAt = new Date(Date.now() + (e.retryAfterSec + 5) * 1000);
		message = 'rate_limited';
	} else {
		nextSyncAt = new Date(Date.now() + backoffMs(failuresSoFar + 1));
		// Short, no payloads: errors from providers must never carry task or health data.
		message = (e instanceof Error ? e.message : 'error').slice(0, 200);
	}
	await setSyncState(ctx, id, { nextSyncAt });
	await recordSyncRun(ctx, id, { startedAt, ok: false, error: message });
}
