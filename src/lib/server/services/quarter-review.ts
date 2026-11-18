import { addDays, dateIn } from '../../core/calendar';
import { habitWeeksBetween, type HabitWeek } from '../../core/habits';
import { metricProgress } from '../../core/progress';
import { monthOf, quarterMonths, type Quarter } from '../../core/quarter';
import type { CardStatus, Direction, GoalType } from '../../core/types';
import { listGoals, listNotes, listPhases, type Goal } from '../repos/goals';
import { listCheckins } from '../repos/habits';
import { getMetric, latestEntry, listEntries, listGoalMetrics } from '../repos/metrics';
import { getOrCreateQuarterReview, saveQuarterItem } from '../repos/quarterly-reviews';
import { NotFoundError, type UserContext } from '../repos/scope';
import { listGoalTasks } from '../repos/tasks';
import { localToUtc } from '../time';
import { summarizeGoal } from './goal-summary';

export interface QuarterMetric {
	metricId: string;
	name: string;
	catalogKey: string | null;
	unit: string;
	decimals: number;
	direction: Direction;
	target: number;
	/** Value when the quarter began (last entry before it, else its first entry). */
	start: number | null;
	/** Last value inside the quarter. */
	end: number | null;
	change: number | null;
	/** True when the change moved toward the target, null without a change. */
	toward: boolean | null;
	progressStart: number | null;
	progressEnd: number | null;
	entries: number;
	/** Measurements inside the quarter (epoch ms), for a sparkline. */
	points: { t: number; v: number }[];
}

export interface QuarterDigest {
	goalId: string;
	title: string;
	type: GoalType;
	/** Status and progress as of today. */
	status: CardStatus;
	progress: number | null;
	metrics: QuarterMetric[];
	tasksDone: number;
	/** Completed linked tasks per month of the quarter. */
	tasksByMonth: { month: string; done: number }[];
	phasesDone: string[];
	/** Phases due in the quarter (up to today) that were not finished by their deadline. */
	phasesMissed: string[];
	habit: { target: number; weeks: HabitWeek[]; met: number } | null;
	notes: number;
}

export interface QuarterContext {
	quarter: Quarter;
	timezone: string;
	weekStart: 0 | 1;
	now?: Date;
}

const MAX_POINTS = 120;

/** Every n-th point so a long daily series stays small in the snapshot; the last one is kept. */
function thin<T>(pts: T[]): T[] {
	if (pts.length <= MAX_POINTS) return pts;
	const step = Math.ceil(pts.length / MAX_POINTS);
	return pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
}

async function quarterMetrics(
	ctx: UserContext,
	goalId: string,
	from: Date,
	to: Date
): Promise<QuarterMetric[]> {
	const links = await listGoalMetrics(ctx, goalId);
	const out: QuarterMetric[] = [];
	for (const gm of links) {
		const metric = await getMetric(ctx, gm.metricId);
		if (!metric) continue;
		const [inside, before] = await Promise.all([
			listEntries(ctx, metric.id, { since: from, until: to }),
			latestEntry(ctx, metric.id, from)
		]);
		const pts = inside.map((e) => ({ t: e.measuredAt.getTime(), v: Number(e.value) }));
		const spec = {
			start: Number(gm.startValue),
			target: Number(gm.targetValue),
			direction: gm.direction
		};
		const start = before ? Number(before.value) : (pts[0]?.v ?? null);
		const end = pts.at(-1)?.v ?? null;
		const change = start !== null && end !== null && pts.length ? end - start : null;
		out.push({
			metricId: metric.id,
			name: metric.name,
			catalogKey: metric.catalogKey,
			unit: metric.unit,
			decimals: metric.decimals,
			direction: gm.direction,
			target: spec.target,
			start,
			end,
			change,
			toward: change === null || change === 0 ? null : change < 0 === (gm.direction === 'down'),
			progressStart: start === null ? null : metricProgress(spec, start),
			progressEnd: end === null ? null : metricProgress(spec, end),
			entries: pts.length,
			points: thin(pts)
		});
	}
	return out;
}

/** What happened to one goal during the quarter. */
export async function digestQuarterGoal(
	ctx: UserContext,
	qc: QuarterContext,
	goal: Goal
): Promise<QuarterDigest> {
	const now = qc.now ?? new Date();
	const { quarter, timezone, weekStart } = qc;
	const from = localToUtc(`${quarter.start}T00:00`, timezone);
	const to = localToUtc(`${quarter.end}T00:00`, timezone);
	const today = dateIn(timezone, now);
	const inside = (d: Date | null) => !!d && d >= from && d < to;

	const [summary, tasks, phases, notes, metrics] = await Promise.all([
		summarizeGoal(ctx, goal, { now, timezone, weekStart }),
		listGoalTasks(ctx, goal.id),
		listPhases(ctx, goal.id),
		listNotes(ctx, goal.id),
		quarterMetrics(ctx, goal.id, from, to)
	]);

	const done = tasks.filter((t) => t.status === 'completed' && inside(t.completedAt));
	const byMonth = new Map(quarterMonths(quarter).map((m) => [m, 0]));
	for (const t of done) {
		const m = monthOf(dateIn(timezone, t.completedAt!));
		if (byMonth.has(m)) byMonth.set(m, byMonth.get(m)! + 1);
	}

	let habit: QuarterDigest['habit'] = null;
	if (goal.type === 'habit') {
		const target = goal.weeklyTarget ?? 1;
		const days = await listCheckins(ctx, goal.id, addDays(quarter.start, -7));
		const weeks = habitWeeksBetween(days, quarter.start, quarter.end, today, weekStart, target);
		habit = { target, weeks, met: weeks.filter((w) => w.met).length };
	}

	return {
		goalId: goal.id,
		title: goal.title,
		type: goal.type,
		status: summary.status,
		progress: summary.progress,
		metrics,
		tasksDone: done.length,
		tasksByMonth: [...byMonth].map(([month, n]) => ({ month, done: n })),
		phasesDone: phases.filter((p) => inside(p.completedAt)).map((p) => p.title),
		phasesMissed: phases
			.filter((p) => p.dueDate >= quarter.start && p.dueDate < quarter.end && p.dueDate < today)
			.filter((p) => !p.completedAt || dateIn(timezone, p.completedAt) > p.dueDate)
			.map((p) => p.title),
		habit,
		notes: notes.filter((n) => inside(n.createdAt)).length
	};
}

export async function buildQuarterDigests(
	ctx: UserContext,
	qc: QuarterContext
): Promise<QuarterDigest[]> {
	const goals = await listGoals(ctx);
	return Promise.all(goals.map((g) => digestQuarterGoal(ctx, qc, g)));
}

/** Saves one step: a snapshot of the goal's quarter and the intention for the next one. */
export async function saveQuarterStep(
	ctx: UserContext,
	qc: QuarterContext,
	input: { goalId: string; intention: string | null }
): Promise<void> {
	const goal = (await listGoals(ctx)).find((g) => g.id === input.goalId);
	if (!goal) throw new NotFoundError('goal');
	const digest = await digestQuarterGoal(ctx, qc, goal);
	const review = await getOrCreateQuarterReview(ctx, qc.quarter.start);
	await saveQuarterItem(ctx, review.id, goal.id, {
		snapshot: digest as unknown as Record<string, unknown>,
		intention: input.intention
	});
}
