import { m } from '#lib/paraglide/messages.js';
import type { Alert } from './core/alerts';

/** Localized one-line text for a goal alert (dashboard and Today). */
export function alertText(a: Pick<Alert, 'kind' | 'detail' | 'days' | 'count'>): string {
	switch (a.kind) {
		case 'phase_late':
			return m.alert_phase_late({ phase: a.detail ?? '', days: a.days ?? 0 });
		case 'phase_at_risk':
			return m.alert_phase_at_risk({ phase: a.detail ?? '' });
		case 'phase_soon':
			return a.days === 0
				? m.alert_phase_today({ phase: a.detail ?? '' })
				: m.alert_phase_soon({ phase: a.detail ?? '', days: a.days ?? 0 });
		case 'metric_behind':
			return m.alert_metric_behind({ metrics: a.detail ?? '' });
		case 'tasks_overdue':
			return m.alert_tasks_overdue({ n: a.count ?? 0 });
		case 'habit_behind':
			return m.alert_habit_behind({ progress: a.detail ?? '' });
		case 'inactive':
			return m.alert_inactive({ days: a.days ?? 0 });
	}
}

export const alertDot = {
	high: 'bg-red-500',
	medium: 'bg-amber-500',
	low: 'bg-neutral-400'
} as const;
