import { db } from '../db';
import {
	dayCounters,
	externalContainers,
	externalRefs,
	goalMetrics,
	goalNotes,
	goalPhases,
	goalTaskLinks,
	goals,
	habitCheckins,
	integrations,
	linkRules,
	metricEntries,
	metricGroups,
	metrics,
	quarterlyReviewItems,
	quarterlyReviews,
	syncRuns,
	tasks,
	users,
	weeklyReviewItems,
	weeklyReviews
} from '../db/schema';
import { eq } from 'drizzle-orm';
import { owned, type UserContext } from './scope';

/** Every table holding user data, by export name. A test checks this against the schema. */
export const EXPORT_TABLES = {
	goals,
	goalPhases,
	goalNotes,
	habitCheckins,
	dayCounters,
	metricGroups,
	metrics,
	goalMetrics,
	metricEntries,
	integrations,
	syncRuns,
	externalContainers,
	externalRefs,
	tasks,
	linkRules,
	goalTaskLinks,
	weeklyReviews,
	weeklyReviewItems,
	quarterlyReviews,
	quarterlyReviewItems
} as const;

/**
 * Everything the user owns, as plain JSON. Secrets are never included: no password hash and no
 * integration credentials (tokens must be re-entered after an import).
 */
export async function exportUserData(ctx: UserContext) {
	const [user] = await db
		.select({
			email: users.email,
			locale: users.locale,
			timezone: users.timezone,
			weekStart: users.weekStart,
			weatherPlace: users.weatherPlace,
			weatherLat: users.weatherLat,
			weatherLon: users.weatherLon,
			createdAt: users.createdAt
		})
		.from(users)
		.where(eq(users.id, ctx.userId));

	const data: Record<string, unknown[]> = {};
	for (const [name, table] of Object.entries(EXPORT_TABLES)) {
		const rows = await db.select().from(table).where(owned(ctx, table));
		data[name] =
			name === 'integrations'
				? rows.map((r) => {
						const { credentialsEnc: _c, leaseUntil: _l, ...safe } = r as Record<string, unknown>;
						void _c;
						void _l;
						return safe;
					})
				: rows;
	}
	return { version: 1, exportedAt: new Date().toISOString(), user, data };
}

/** Deletes the account and, through ON DELETE CASCADE, everything it owns. */
export async function deleteAccount(ctx: UserContext): Promise<void> {
	await db.delete(users).where(eq(users.id, ctx.userId));
}
