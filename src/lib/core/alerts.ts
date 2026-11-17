import { daysBetween } from './calendar';
import type { CardStatus, GoalType, PhaseStatus } from './types';

/** Structural subset of a goal summary; keeps core independent of the server layer. */
export interface AlertInput {
	goal: { id: string; title: string };
	type: GoalType;
	status: CardStatus;
	idleDays: number | null;
	phases: { title: string; dueDate: string; done: boolean; status: PhaseStatus }[];
	openTasks: { dueDate: string | null }[];
	metrics: { metric: { name: string }; behind: boolean }[];
	habit?: { done: number; target: number } | null;
}

export type AlertKind =
	| 'phase_late'
	| 'phase_at_risk'
	| 'phase_soon'
	| 'metric_behind'
	| 'tasks_overdue'
	| 'habit_behind'
	| 'inactive';

export interface Alert {
	kind: AlertKind;
	severity: 'high' | 'medium' | 'low';
	goalId: string;
	goalTitle: string;
	/** Phase title or metric names, depending on the kind. */
	detail?: string;
	days?: number;
	count?: number;
}

const SOON_DAYS = 7;
const RANK = { high: 0, medium: 1, low: 2 } as const;

/** Things that need attention today, most urgent first. */
export function buildAlerts(goals: AlertInput[], today: string): Alert[] {
	const out: Alert[] = [];
	for (const g of goals) {
		const base = { goalId: g.goal.id, goalTitle: g.goal.title };

		for (const p of g.phases) {
			if (p.done) continue;
			if (p.status === 'late') {
				out.push({
					...base,
					kind: 'phase_late',
					severity: 'high',
					detail: p.title,
					days: daysBetween(p.dueDate, today)
				});
			} else if (p.status === 'at_risk') {
				out.push({ ...base, kind: 'phase_at_risk', severity: 'medium', detail: p.title });
			} else {
				const left = daysBetween(today, p.dueDate);
				if (left >= 0 && left <= SOON_DAYS)
					out.push({ ...base, kind: 'phase_soon', severity: 'low', detail: p.title, days: left });
			}
		}

		if (g.type === 'metric' && g.status === 'behind') {
			const names = g.metrics
				.filter((m) => m.behind)
				.map((m) => m.metric.name)
				.join(', ');
			out.push({ ...base, kind: 'metric_behind', severity: 'high', detail: names });
		}

		if (g.habit && g.status === 'behind')
			out.push({
				...base,
				kind: 'habit_behind',
				severity: 'medium',
				detail: `${g.habit.done}/${g.habit.target}`
			});

		const overdue = g.openTasks.filter((t) => t.dueDate && t.dueDate < today).length;
		if (overdue > 0)
			out.push({ ...base, kind: 'tasks_overdue', severity: 'medium', count: overdue });

		if (g.status === 'inactive')
			out.push({ ...base, kind: 'inactive', severity: 'low', days: g.idleDays ?? undefined });
	}
	return out.sort((a, b) => RANK[a.severity] - RANK[b.severity] || (b.days ?? 0) - (a.days ?? 0));
}
