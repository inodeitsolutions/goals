import { and, eq, type SQL } from 'drizzle-orm';
import type { AnyMySqlColumn } from 'drizzle-orm/mysql-core';

/** Identity every repo call runs as. Built once per request from the session. */
export interface UserContext {
	userId: string;
}

type Owned = { userId: AnyMySqlColumn };

/** `user_id = ctx.userId [AND extra]`. The only way repos build WHERE clauses. */
export function owned(ctx: UserContext, table: Owned, extra?: SQL | undefined): SQL {
	const base = eq(table.userId, ctx.userId);
	return (extra ? and(base, extra) : base) as SQL;
}

/** Stamps the owner on insert values so a caller can never choose another user. */
export function withOwner<V extends object>(ctx: UserContext, values: V): V & { userId: string } {
	return { ...values, userId: ctx.userId };
}

export class NotFoundError extends Error {
	constructor(what: string) {
		super(`${what} not found`);
	}
}
