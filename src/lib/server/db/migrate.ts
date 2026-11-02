import { migrate } from 'drizzle-orm/mysql2/migrator';
import type { Db } from './client';

export async function runMigrations(db: Db, folder = 'drizzle'): Promise<void> {
	await migrate(db, { migrationsFolder: folder });
}
