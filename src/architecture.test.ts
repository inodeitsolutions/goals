import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { getTableConfig } from 'drizzle-orm/mysql-core';
import { describe, expect, it } from 'vitest';
import * as schema from './lib/server/db/schema';

function walk(dir: string): string[] {
	return readdirSync(dir).flatMap((f) => {
		const p = join(dir, f);
		return statSync(p).isDirectory() ? walk(p) : [p];
	});
}

describe('architecture', () => {
	it('keeps concrete provider ids out of the core', () => {
		// Provider ids are the folder names under integrations/ (except the built-in `local`).
		const ids = readdirSync('src/lib/server/integrations').filter(
			(f) => statSync(join('src/lib/server/integrations', f)).isDirectory() && f !== 'local'
		);
		const files = [...walk('src/lib'), ...walk('src/routes')].filter(
			(f) =>
				/\.(ts|svelte)$/.test(f) &&
				!f.includes('/integrations/') &&
				!f.endsWith('.test.ts') &&
				!f.includes('/paraglide/')
		);
		const offenders: string[] = [];
		for (const f of files) {
			const text = readFileSync(f, 'utf8');
			for (const id of ids) {
				if (new RegExp(`['"\`]${id}['"\`]`).test(text)) offenders.push(`${f}: '${id}'`);
			}
		}
		expect(offenders).toEqual([]);
	});

	it('gives every user-data table a user_id (only users is exempt)', () => {
		const missing: string[] = [];
		let checked = 0;
		for (const value of Object.values(schema)) {
			if (typeof value !== 'object' || value === null) continue;
			let cfg;
			try {
				cfg = getTableConfig(value as never);
			} catch {
				continue;
			}
			if (cfg.name === 'users') continue;
			checked++;
			if (!cfg.columns.some((c) => c.name === 'user_id')) missing.push(cfg.name);
		}
		expect(checked).toBeGreaterThan(15);
		expect(missing).toEqual([]);
	});
});
