import { char, customType, datetime, text } from 'drizzle-orm/mysql-core';
import { ulid } from 'ulid';

export const newId = (): string => ulid();

/** CHAR(26) ULID primary key, generated in the application (no DB functions). */
export const pk = () =>
	char('id', { length: 26 })
		.primaryKey()
		.$defaultFn(() => newId());

export const idRef = (name: string) => char(name, { length: 26 });

/** UTC DATETIME(3). The connection is pinned to +00:00 (see client.ts). */
export const utc = (name: string) => datetime(name, { mode: 'date', fsp: 3 });

export const createdAt = () =>
	utc('created_at')
		.notNull()
		.$defaultFn(() => new Date());

/**
 * JSON stored as TEXT. MariaDB's JSON is an alias of LONGTEXT and MySQL's is a real
 * type with a different driver round-trip, so we avoid it and parse in the app.
 */
export const jsonText = <T>(name: string) =>
	customType<{ data: T; driverData: string }>({
		dataType: () => 'text',
		toDriver: (v) => JSON.stringify(v),
		fromDriver: (v) => JSON.parse(v) as T
	})(name);

export const longText = (name: string) => text(name);
