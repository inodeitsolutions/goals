import { createDb } from '../lib/server/db/client';
import { runMigrations } from '../lib/server/db/migrate';

/** Wipes the test database and applies all migrations once per run. */
export default async function setup() {
	const url = process.env.TEST_DATABASE_URL;
	if (!url) throw new Error('TEST_DATABASE_URL is not set (see .env.test, docker-compose.dev.yml)');
	const { db, pool } = createDb(url);
	const [rows] = await pool.query(
		"SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()"
	);
	await pool.query('SET FOREIGN_KEY_CHECKS = 0');
	for (const r of rows as { t: string }[]) await pool.query(`DROP TABLE \`${r.t}\``);
	await pool.query('SET FOREIGN_KEY_CHECKS = 1');
	await runMigrations(db);
	await pool.end();
}
