/**
 * In-app reminders shown on the "Today" screen (there is no push or email). They complement the
 * goal alerts (`alerts.ts`) with things the user has to do: review the week, take a measurement
 * that is due, fix a broken integration.
 */

export interface ReminderInput {
	now: Date;
	reviewDue: boolean;
	/** Metrics linked to active goals, with their latest entry. */
	metrics: {
		goalId: string;
		metric: { id: string; name: string; catalogKey: string | null };
		lastAt: Date | null;
	}[];
	integrations: { id: string; label: string; lastError: string | null; failureCount: number }[];
}

export type Reminder =
	| { kind: 'review_due' }
	| {
			kind: 'metric_stale';
			goalId: string;
			metric: { id: string; name: string; catalogKey: string | null };
			/** Days since the last entry, null when there is none yet. */
			days: number | null;
	  }
	| { kind: 'sync_auth' | 'sync_failing'; integrationId: string; label: string };

/** A linked metric with no entry for this long asks for a measurement. */
export const STALE_DAYS = 7;
/** Transient failures are retried quietly; this many in a row become a reminder. */
const FAILING_AFTER = 3;
const DAY_MS = 86_400_000;

export function buildReminders(input: ReminderInput): Reminder[] {
	const out: Reminder[] = [];
	if (input.reviewDue) out.push({ kind: 'review_due' });

	for (const i of input.integrations) {
		if (i.lastError === 'auth')
			out.push({ kind: 'sync_auth', integrationId: i.id, label: i.label });
		else if (i.lastError && i.failureCount >= FAILING_AFTER)
			out.push({ kind: 'sync_failing', integrationId: i.id, label: i.label });
	}

	// One reminder per metric even when several goals use it; the oldest gap first.
	const seen = new Set<string>();
	const stale: Extract<Reminder, { kind: 'metric_stale' }>[] = [];
	for (const m of input.metrics) {
		if (seen.has(m.metric.id)) continue;
		seen.add(m.metric.id);
		const days = m.lastAt ? Math.floor((input.now.getTime() - m.lastAt.getTime()) / DAY_MS) : null;
		if (days === null || days >= STALE_DAYS)
			stale.push({ kind: 'metric_stale', goalId: m.goalId, metric: m.metric, days });
	}
	stale.sort((a, b) => (b.days ?? Infinity) - (a.days ?? Infinity));
	return [...out, ...stale];
}
