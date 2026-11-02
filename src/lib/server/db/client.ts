import { drizzle } from 'drizzle-orm/mysql2';
import { createPool, type Pool } from 'mysql2/promise';
import * as schema from './schema';

export type Db = ReturnType<typeof createDb>['db'];

/**
 * Pool pinned to UTC with utf8mb4. All instants are written as UTC Dates; we never rely on
 * server-side NOW()/TIMESTAMP conversions, so the DB server time zone is irrelevant.
 */
export function createDb(url: string) {
	const pool: Pool = createPool({
		uri: url,
		charset: 'utf8mb4_unicode_ci',
		timezone: 'Z',
		decimalNumbers: false, // DECIMAL stays a string, never a float
		connectionLimit: 10
	});
	pool.on('connection', (conn) => {
		conn.query("SET time_zone = '+00:00'");
	});
	const db = drizzle(pool, { schema, mode: 'default' });
	return { db, pool };
}
