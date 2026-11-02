import { purgeExpiredSessions } from '../auth/session';
import { config } from '../config';
import { findDue } from './lease';
import { syncIntegration } from './runner';

const TICK_MS = 60_000;
const KEY = Symbol.for('goals.scheduler');

/** In-process scheduler. Safe with several replicas because every run takes a DB lease first. */
export function startScheduler(): void {
	const g = globalThis as Record<symbol, unknown>;
	if (g[KEY] || !config().SYNC_ENABLED) return; // also guards against dev hot-reload duplicates
	let running = false;
	let lastPurge = 0;
	const timer = setInterval(async () => {
		if (running) return;
		running = true;
		try {
			for (const due of await findDue()) await syncIntegration({ userId: due.userId }, due.id);
			if (Date.now() - lastPurge > 6 * 3600_000) {
				lastPurge = Date.now();
				await purgeExpiredSessions();
			}
		} catch (e) {
			console.error('scheduler tick failed:', e instanceof Error ? e.message : 'error');
		} finally {
			running = false;
		}
	}, TICK_MS);
	timer.unref();
	g[KEY] = timer;
}
