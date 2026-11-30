import { buildAlerts } from '../../core/alerts';
import { capacityOf, loadOf } from '../../core/capacity';
import { dateIn, previousWeekStart, weekStartOf } from '../../core/calendar';
import { buildReminders } from '../../core/reminders';
import { listGoals } from '../repos/goals';
import { listIntegrations } from '../repos/integrations';
import { getReview, previousFocus } from '../repos/reviews';
import type { UserContext } from '../repos/scope';
import { buildBoardTasks } from './board';
import { counterViews } from './counters';
import { summarizeGoal } from './goal-summary';

/**
 * Everything for the "Today" screen: tasks that are overdue or due today, this week's focus from
 * the last review, goal alerts and in-app reminders.
 */
export async function buildToday(
	ctx: UserContext,
	user: {
		timezone: string;
		weekStart: number;
		capacityWeekdayMin?: number | null;
		capacityWeekendMin?: number | null;
	},
	now = new Date()
) {
	const weekStart = user.weekStart === 0 ? 0 : 1;
	const today = dateIn(user.timezone, now);
	const goals = await listGoals(ctx);
	const opts = { timezone: user.timezone, weekStart, now };
	const [summaries, tasks, integrations, lastReview, counters] = await Promise.all([
		Promise.all(goals.map((g) => summarizeGoal(ctx, g, opts))),
		buildBoardTasks(ctx, { timezone: user.timezone, now }),
		listIntegrations(ctx),
		getReview(ctx, previousWeekStart(today, weekStart)),
		counterViews(ctx, today)
	]);

	// The review of last week sets the focus for this one.
	const thisWeek = weekStartOf(today, weekStart);
	const focus = (
		await Promise.all(
			goals.map(async (g) => {
				const f = await previousFocus(ctx, g.id, thisWeek);
				return f ? { goalId: g.id, goalTitle: g.title, focus: f.focus } : null;
			})
		)
	).filter((f) => f !== null);

	const open = tasks.filter((t) => t.status === 'open' && t.dueDate);
	const byPriority = (a: (typeof tasks)[number], b: (typeof tasks)[number]) =>
		b.priority - a.priority || (a.dueDate ?? '').localeCompare(b.dueDate ?? '');

	const dueToday = open.filter((t) => t.dueDate === today).sort(byPriority);
	const overdue = open.filter((t) => t.dueDate! < today).sort(byPriority);
	const capacity = {
		weekdayMin: user.capacityWeekdayMin ?? null,
		weekendMin: user.capacityWeekendMin ?? null
	};
	return {
		today,
		weekStart: weekStart as 0 | 1,
		overdue,
		dueToday,
		/** Today's planned effort; overdue work is listed apart and not counted in. */
		todayLoad: loadOf(dueToday, capacityOf(today, capacity)),
		doneToday: tasks.filter((t) => t.status === 'completed' && t.completedDate === today).length,
		focus,
		counters,
		habits: summaries.flatMap((s) =>
			s.habit
				? [
						{
							goalId: s.goal.id,
							title: s.goal.title,
							done: s.habit.done,
							target: s.habit.target,
							streak: s.habit.streak,
							doneToday: s.habit.days.includes(today)
						}
					]
				: []
		),
		alerts: buildAlerts(summaries, today).filter((a) => a.kind !== 'tasks_overdue'),
		reminders: buildReminders({
			now,
			reviewDue: goals.length > 0 && !lastReview?.review.completedAt,
			metrics: summaries.flatMap((s) =>
				s.metrics.map((m) => ({ goalId: s.goal.id, metric: m.metric, lastAt: m.lastAt }))
			),
			// File imports fail on a bad upload, not on their own; only scheduled syncs count.
			integrations: integrations.filter((i) => i.syncIntervalMin > 0)
		})
	};
}
