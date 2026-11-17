import { isTargetReached, metricProgress, ratioDone } from '../../core/progress';
import { cardStatus, isMetricBehind, phaseStatus } from '../../core/status';
import { startOfWeek } from '../../core/time';
import { addDays, dateIn, weekStartOf } from '../../core/calendar';
import { habitBehind, habitStreak, habitWeeks, type HabitWeek } from '../../core/habits';
import { lastCheckin, listCheckins } from '../repos/habits';
import { localToUtc } from '../time';
import { listGoalTasks, type LinkedTask } from '../repos/tasks';
import { computeTrend } from '../../core/trend';
import type { CardStatus, GoalType, PhaseStatus } from '../../core/types';
import { type Goal, latestNoteAt, listPhases } from '../repos/goals';
import {
	listEntries,
	listGoalMetrics,
	getMetric,
	latestEntry,
	type GoalMetric,
	type Metric
} from '../repos/metrics';
import type { UserContext } from '../repos/scope';

const DAY_MS = 86_400_000;
const CHART_DAYS = 180;

export interface MetricSummary {
	goalMetricId: string;
	metric: Pick<Metric, 'id' | 'name' | 'unit' | 'decimals' | 'catalogKey' | 'groupId'>;
	start: number;
	target: number;
	direction: 'up' | 'down';
	targetDate: string | null;
	current: number | null;
	/** When `current` was measured. */
	lastAt: Date | null;
	progress: number;
	reached: boolean;
	behind: boolean;
	/** ISO date the trend line reaches the target, null when unknown / moving away. */
	etaIso: string | null;
	trendAway: boolean;
	hasTrend: boolean;
	points: { t: number; v: number }[]; // epoch ms, for the chart
}

export interface PhaseSummary {
	id: string;
	taskDone: number;
	taskTotal: number;
	title: string;
	startDate: string | null;
	dueDate: string;
	done: boolean;
	completedAt: Date | null;
	status: PhaseStatus;
}

export interface HabitSummary {
	target: number;
	/** Check-ins this week. */
	done: number;
	/** Weeks in a row that met the quota (see habitStreak). */
	streak: number;
	/** Last HABIT_WEEKS weeks, oldest first, the current week last. */
	weeks: HabitWeek[];
	/** Check-in days inside `weeks`. */
	days: string[];
	today: string;
}

const HABIT_WEEKS = 8;

export interface GoalSummary {
	goal: Goal;
	type: GoalType;
	status: CardStatus;
	/** 0..1, null for ongoing areas. */
	progress: number | null;
	nextDeadline: string | null;
	metrics: MetricSummary[];
	phases: PhaseSummary[];
	habit: HabitSummary | null;
	/** Tasks linked through rules (any goal type). Open ones are ordered by priority, then due. */
	openTasks: LinkedTask[];
	completedTasks: LinkedTask[];
	doneThisWeek: number;
	idleDays: number | null;
}

export interface SummaryOptions {
	now?: Date;
	timezone: string;
	weekStart: number;
}

const byUrgency = (a: LinkedTask, b: LinkedTask) =>
	b.priority - a.priority || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999');

const parseDay = (d: string) => new Date(`${d}T00:00:00Z`);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const max = (dates: (Date | null | undefined)[]): Date | null =>
	dates.reduce<Date | null>((a, d) => (d && (!a || d > a) ? d : a), null);

async function summarizeMetric(
	ctx: UserContext,
	gm: GoalMetric,
	goalTargetDate: string | null,
	now: Date
): Promise<{ summary: MetricSummary; lastAt: Date | null } | null> {
	const metric = await getMetric(ctx, gm.metricId);
	if (!metric) return null;
	const entries = await listEntries(ctx, metric.id, {
		since: new Date(now.getTime() - CHART_DAYS * DAY_MS)
	});
	const all = entries.map((e) => ({ at: e.measuredAt, value: Number(e.value) }));
	const spec = {
		start: Number(gm.startValue),
		target: Number(gm.targetValue),
		direction: gm.direction
	};
	// The chart only covers CHART_DAYS, but "current" is the latest entry however old it is.
	const older = all.length ? undefined : await latestEntry(ctx, metric.id);
	const latest =
		all.at(-1) ?? (older ? { at: older.measuredAt, value: Number(older.value) } : null);
	const current = latest?.value ?? null;
	const reached = current !== null && isTargetReached(spec, current);
	const trend = computeTrend(all, spec.target, spec.direction, now);
	const deadline = gm.targetDate ?? goalTargetDate;
	const behind = isMetricBehind({
		now,
		targetDate: deadline ? parseDay(deadline) : null,
		reached,
		trend
	});
	return {
		lastAt: latest?.at ?? null,
		summary: {
			goalMetricId: gm.id,
			metric: {
				id: metric.id,
				name: metric.name,
				unit: metric.unit,
				decimals: metric.decimals,
				catalogKey: metric.catalogKey,
				groupId: metric.groupId
			},
			...spec,
			targetDate: deadline,
			current,
			lastAt: latest?.at ?? null,
			progress: current === null ? 0 : metricProgress(spec, current),
			reached,
			behind,
			etaIso: trend?.eta ? trend.eta.toISOString() : null,
			trendAway: trend ? !trend.towardTarget && !reached : false,
			hasTrend: trend !== null,
			points: all.map((p) => ({ t: p.at.getTime(), v: p.value }))
		}
	};
}

export async function summarizeGoal(
	ctx: UserContext,
	goal: Goal,
	{ now = new Date(), timezone, weekStart }: SummaryOptions
): Promise<GoalSummary> {
	const noteAt = await latestNoteAt(ctx, goal.id);
	const linked = await listGoalTasks(ctx, goal.id);
	const openTasks = linked.filter((t) => t.status === 'open').sort(byUrgency);
	const completedTasks = linked
		.filter((t) => t.status === 'completed')
		.sort((a, b) => (b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0));
	const weekStartAt = startOfWeek(now, timezone, weekStart === 0 ? 0 : 1);
	const doneThisWeek = completedTasks.filter(
		(t) => t.completedAt && t.completedAt >= weekStartAt
	).length;

	const base = {
		goal,
		type: goal.type,
		metrics: [] as MetricSummary[],
		phases: [] as PhaseSummary[],
		habit: null as HabitSummary | null
	};

	let progress: number | null = null;
	let behind = false;
	let hasData = true;
	let lastActivity: Date | null = max([noteAt, ...completedTasks.map((t) => t.completedAt)]);
	let nextDeadline: string | null;

	if (goal.type === 'metric') {
		const links = await listGoalMetrics(ctx, goal.id);
		const parts = (
			await Promise.all(links.map((l) => summarizeMetric(ctx, l, goal.targetDate, now)))
		).filter((p): p is NonNullable<typeof p> => p !== null);
		base.metrics = parts.map((p) => p.summary);
		hasData = parts.some((p) => p.summary.current !== null);
		progress = parts.length
			? parts.reduce((a, p) => a + p.summary.progress, 0) / parts.length
			: null;
		behind = parts.some((p) => p.summary.behind);
		lastActivity = max([lastActivity, ...parts.map((p) => p.lastAt)]);
		const dl = parts
			.map((p) => p.summary.targetDate)
			.filter((d): d is string => !!d)
			.sort();
		nextDeadline = dl[0] ?? goal.targetDate;
	} else if (goal.type === 'project') {
		const phases = await listPhases(ctx, goal.id);
		base.phases = phases.map((p) => {
			const mine = linked.filter((t) => t.phaseId === p.id);
			const taskDone = mine.filter((t) => t.status === 'completed').length;
			return {
				id: p.id,
				title: p.title,
				startDate: p.startDate,
				dueDate: p.dueDate,
				done: p.completedAt !== null,
				completedAt: p.completedAt,
				taskDone,
				taskTotal: mine.length,
				status: phaseStatus(
					{
						startDate: p.startDate ? parseDay(p.startDate) : null,
						dueDate: parseDay(p.dueDate),
						completedAt: p.completedAt,
						progress: mine.length ? ratioDone(taskDone, mine.length) : null
					},
					now
				)
			};
		});
		const phasesDone = base.phases.filter((p) => p.done).length;
		hasData = phases.length > 0 || linked.length > 0;
		// Linked tasks are the truer measure; without any, fall back to completed phases.
		progress = linked.length
			? ratioDone(completedTasks.length, linked.length)
			: phases.length
				? ratioDone(phasesDone, phases.length)
				: null;
		behind = base.phases.some((p) => p.status === 'late' || p.status === 'at_risk');
		lastActivity = max([lastActivity, ...phases.map((p) => p.completedAt)]);
		const open = base.phases
			.filter((p) => !p.done)
			.map((p) => p.dueDate)
			.sort();
		nextDeadline = open[0] ?? goal.targetDate;
	} else if (goal.type === 'habit') {
		const ws = weekStart === 0 ? 0 : 1;
		const today = dateIn(timezone, now);
		const target = goal.weeklyTarget ?? 1;
		const since = addDays(weekStartOf(today, ws), -(HABIT_WEEKS - 1) * 7);
		const [days, last] = await Promise.all([
			listCheckins(ctx, goal.id, since),
			lastCheckin(ctx, goal.id)
		]);
		const weeks = habitWeeks(days, today, ws, target, HABIT_WEEKS);
		const done = weeks.at(-1)!.done;
		base.habit = { target, done, streak: habitStreak(weeks), weeks, days, today };
		progress = Math.min(1, done / target);
		behind = habitBehind(done, target, today, ws);
		hasData = last !== null;
		lastActivity = max([lastActivity, last ? localToUtc(`${last}T00:00`, timezone) : null]);
		nextDeadline = goal.targetDate;
	} else {
		// Ongoing area: no progress bar; the nearest open-task deadline is the "next deadline".
		const due = openTasks
			.map((t) => t.dueDate)
			.filter((d): d is string => !!d)
			.sort();
		nextDeadline = due[0] ?? null;
	}

	// A goal that has data counts as active since its creation, so it is not flagged idle on day
	// one. One with nothing to measure yet stays `no_data` until the first entry/phase/note.
	const effectiveHasData = goal.type === 'area' ? true : hasData;
	if (effectiveHasData) lastActivity = max([lastActivity, goal.createdAt]);

	const status = cardStatus({
		now,
		lastActivity,
		inactivityDays: goal.inactivityDays,
		behind,
		hasData: effectiveHasData
	});
	const idleDays = lastActivity
		? Math.floor((now.getTime() - lastActivity.getTime()) / DAY_MS)
		: null;
	return {
		...base,
		status,
		progress,
		nextDeadline: nextDeadline ? isoDay(parseDay(nextDeadline)) : null,
		openTasks,
		completedTasks,
		doneThisWeek,
		idleDays
	};
}
