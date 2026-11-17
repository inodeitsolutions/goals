import { addDays } from '../../core/calendar';
import type { CardStatus, GoalType } from '../../core/types';
import { listGoals, listNotes, type Goal, type Note } from '../repos/goals';
import { addEntry } from '../repos/metrics';
import { getOrCreateReview, saveReviewItem } from '../repos/reviews';
import { NotFoundError, type UserContext } from '../repos/scope';
import { localToUtc } from '../time';
import { summarizeGoal, type GoalSummary } from './goal-summary';

export interface MetricDigest {
	metricId: string;
	name: string;
	catalogKey: string | null;
	unit: string;
	decimals: number;
	/** Measurements inside the reviewed week. 0 means a measurement is missing. */
	entries: number;
	first: number | null;
	last: number | null;
	change: number | null;
	current: number | null;
	target: number;
	reached: boolean;
}

export interface GoalDigest {
	goalId: string;
	title: string;
	type: GoalType;
	status: CardStatus;
	progress: number | null;
	metrics: MetricDigest[];
	tasksDone: number;
	tasksDoneTitles: string[];
	openTasks: number;
	overdueTasks: number;
	phasesDone: string[];
	phasesDueSoon: { title: string; dueDate: string }[];
	phasesLate: string[];
	notes: number;
	/** Habit goals: check-ins in the reviewed week (missing in snapshots older than habits). */
	habit?: { done: number; target: number } | null;
}

export interface WeekBounds {
	from: Date;
	to: Date;
}

export function weekBounds(weekStart: string, timezone: string): WeekBounds {
	return {
		from: localToUtc(`${weekStart}T00:00`, timezone),
		to: localToUtc(`${addDays(weekStart, 7)}T00:00`, timezone)
	};
}

const within = (d: Date | null | undefined, b: WeekBounds) => !!d && d >= b.from && d < b.to;
const SOON_DAYS = 14;

/** What happened to one goal in the reviewed week. Pure: all inputs are already loaded. */
export function digestOf(
	s: GoalSummary,
	notes: Pick<Note, 'createdAt'>[],
	b: WeekBounds,
	today: string
): GoalDigest {
	const doneInWeek = s.completedTasks.filter((t) => within(t.completedAt, b));
	return {
		goalId: s.goal.id,
		title: s.goal.title,
		type: s.type,
		status: s.status,
		progress: s.progress,
		metrics: s.metrics.map((m) => {
			const pts = m.points.filter((p) => p.t >= b.from.getTime() && p.t < b.to.getTime());
			const first = pts[0]?.v ?? null;
			const last = pts.at(-1)?.v ?? null;
			return {
				metricId: m.metric.id,
				name: m.metric.name,
				catalogKey: m.metric.catalogKey,
				unit: m.metric.unit,
				decimals: m.metric.decimals,
				entries: pts.length,
				first,
				last,
				change: first !== null && last !== null ? last - first : null,
				current: m.current,
				target: m.target,
				reached: m.reached
			};
		}),
		tasksDone: doneInWeek.length,
		tasksDoneTitles: doneInWeek.slice(0, 8).map((t) => t.title),
		openTasks: s.openTasks.length,
		overdueTasks: s.openTasks.filter((t) => t.dueDate && t.dueDate < today).length,
		phasesDone: s.phases.filter((p) => within(p.completedAt, b)).map((p) => p.title),
		phasesDueSoon: s.phases
			.filter(
				(p) =>
					!p.done &&
					p.status !== 'late' &&
					p.dueDate >= today &&
					p.dueDate <= addDays(today, SOON_DAYS)
			)
			.map((p) => ({ title: p.title, dueDate: p.dueDate })),
		phasesLate: s.phases.filter((p) => !p.done && p.status === 'late').map((p) => p.title),
		notes: notes.filter((n) => within(n.createdAt, b)).length
	};
}

export interface ReviewContext {
	weekStart: string;
	timezone: string;
	userWeekStart: number;
	today: string;
	now?: Date;
}

async function digestGoal(
	ctx: UserContext,
	rc: ReviewContext,
	goal: Goal,
	now: Date
): Promise<GoalDigest> {
	const [summary, notes] = await Promise.all([
		summarizeGoal(ctx, goal, { now, timezone: rc.timezone, weekStart: rc.userWeekStart }),
		listNotes(ctx, goal.id)
	]);
	const week = summary.habit?.weeks.find((w) => w.start === rc.weekStart);
	return {
		...digestOf(summary, notes, weekBounds(rc.weekStart, rc.timezone), rc.today),
		habit: summary.habit ? { done: week?.done ?? 0, target: summary.habit.target } : null
	};
}

export async function buildDigests(ctx: UserContext, rc: ReviewContext): Promise<GoalDigest[]> {
	const now = rc.now ?? new Date();
	const goals = await listGoals(ctx);
	return Promise.all(goals.map((g) => digestGoal(ctx, rc, g, now)));
}

/**
 * Saves one review step: records the missing measurements the user typed in (dated inside the
 * reviewed week when it is already over), then stores a snapshot of the goal and the focus text.
 */
export async function saveReviewStep(
	ctx: UserContext,
	rc: ReviewContext,
	input: { goalId: string; focus: string | null; values: Record<string, string> }
): Promise<void> {
	const now = rc.now ?? new Date();
	const bounds = weekBounds(rc.weekStart, rc.timezone);
	// Only this goal is summarized (twice: before and after the new entries), not every goal.
	const goal = (await listGoals(ctx)).find((g) => g.id === input.goalId);
	if (!goal) throw new NotFoundError('goal');
	const before = await digestGoal(ctx, rc, goal, now);

	// Only metrics that belong to this goal can be filled in from its step.
	const allowed = new Set(before.metrics.map((m) => m.metricId));
	const at = bounds.to <= now ? localToUtc(`${addDays(rc.weekStart, 6)}T12:00`, rc.timezone) : now;
	for (const [metricId, value] of Object.entries(input.values)) {
		if (!allowed.has(metricId) || value.trim() === '') continue;
		await addEntry(ctx, { metricId, value, measuredAt: at, note: 'weekly review' });
	}

	const digest = await digestGoal(ctx, rc, goal, now);
	const review = await getOrCreateReview(ctx, rc.weekStart);
	await saveReviewItem(ctx, review.id, input.goalId, {
		snapshot: digest as unknown as Record<string, unknown>,
		focus: input.focus
	});
}
