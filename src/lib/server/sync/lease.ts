import { and, eq, isNotNull, isNull, lte, or } from 'drizzle-orm';
import { db } from '../db';
import { integrations } from '../db/schema';

const LEASE_MS = 5 * 60_000;

/**
 * Atomic per-integration lease: exactly one process can hold it, so several app replicas (or a
 * manual sync racing the scheduler) never sync the same account at once. Portable UPDATE with a
 * condition; the affected-row count says whether we won.
 */
export async function acquireLease(
	userId: string,
	integrationId: string,
	now = new Date()
): Promise<boolean> {
	const [res] = await db
		.update(integrations)
		.set({ leaseUntil: new Date(now.getTime() + LEASE_MS) })
		.where(
			and(
				eq(integrations.id, integrationId),
				eq(integrations.userId, userId),
				or(isNull(integrations.leaseUntil), lte(integrations.leaseUntil, now))
			)
		);
	return res.affectedRows === 1;
}

export async function releaseLease(userId: string, integrationId: string): Promise<void> {
	await db
		.update(integrations)
		.set({ leaseUntil: null })
		.where(and(eq(integrations.id, integrationId), eq(integrations.userId, userId)));
}

/** System-level query (all users) used only by the scheduler. */
export async function findDue(now = new Date(), limit = 5) {
	return db
		.select({ id: integrations.id, userId: integrations.userId })
		.from(integrations)
		.where(
			and(
				eq(integrations.enabled, true),
				isNotNull(integrations.nextSyncAt),
				lte(integrations.nextSyncAt, now),
				or(isNull(integrations.leaseUntil), lte(integrations.leaseUntil, now))
			)
		)
		.limit(limit);
}
