import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { externalRefs } from '../db/schema';
import { getIntegration } from './integrations';
import { NotFoundError, owned, withOwner, type UserContext } from './scope';

/** Mappings app id -> provider id for things the app pushes out (e.g. calendar events). */
export interface PushedRef {
	internalId: string;
	externalId: string;
	version: string | null;
}

export async function listPushedRefs(
	ctx: UserContext,
	integrationId: string,
	entityType: string
): Promise<PushedRef[]> {
	return db
		.select({
			internalId: externalRefs.internalId,
			externalId: externalRefs.externalId,
			version: externalRefs.externalVersion
		})
		.from(externalRefs)
		.where(
			owned(
				ctx,
				externalRefs,
				and(eq(externalRefs.integrationId, integrationId), eq(externalRefs.entityType, entityType))
			)
		);
}

/** Records (or replaces) the provider id and version for one app id. */
export async function putPushedRef(
	ctx: UserContext,
	integrationId: string,
	entityType: string,
	ref: PushedRef
): Promise<void> {
	if (!(await getIntegration(ctx, integrationId))) throw new NotFoundError('integration');
	await db.transaction(async (tx) => {
		await tx
			.delete(externalRefs)
			.where(
				owned(
					ctx,
					externalRefs,
					and(
						eq(externalRefs.integrationId, integrationId),
						eq(externalRefs.entityType, entityType),
						eq(externalRefs.internalId, ref.internalId)
					)
				)
			);
		await tx.insert(externalRefs).values(
			withOwner(ctx, {
				integrationId,
				entityType,
				internalId: ref.internalId,
				externalId: ref.externalId,
				externalVersion: ref.version
			})
		);
	});
}

export async function deletePushedRef(
	ctx: UserContext,
	integrationId: string,
	entityType: string,
	internalId: string
): Promise<void> {
	await db
		.delete(externalRefs)
		.where(
			owned(
				ctx,
				externalRefs,
				and(
					eq(externalRefs.integrationId, integrationId),
					eq(externalRefs.entityType, entityType),
					eq(externalRefs.internalId, internalId)
				)
			)
		);
}
