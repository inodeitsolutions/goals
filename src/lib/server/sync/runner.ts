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
import { rebuildLinks } from '../services/links';
import { openProvider } from '../services/provider';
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
		const opened = await openProvider(ctx, integrationId);
		if (!opened?.provider.tasks) {
			// Nothing to sync (module gone or no task capability): stop the scheduler picking it up.
			await setSyncState(ctx, integrationId, { nextSyncAt: null });
			return 'unsupported';
		}
		const { integration } = opened;

		const result = await opened.provider.tasks.syncTasks(integration.syncCursor);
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
		// Opening the provider can fail too (undecryptable credentials); without rescheduling here
		// the scheduler would retry it on every tick.
		await handleFailure(ctx, integrationId, startedAt, e);
		return 'error';
	} finally {
		await releaseLease(ctx.userId, integrationId);
	}
}

async function handleFailure(ctx: UserContext, id: string, startedAt: Date, e: unknown) {
	const failuresSoFar = (await getIntegration(ctx, id))?.failureCount ?? 0;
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
