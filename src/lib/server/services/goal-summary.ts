import { isTargetReached, metricProgress, ratioDone } from '../../core/progress';
import { cardStatus, isMetricBehind, phaseStatus } from '../../core/status';
import { computeTrend } from '../../core/trend';
import type { CardStatus, GoalType, PhaseStatus } from '../../core/types';
import { type Goal, latestNoteAt, listPhases } from '../repos/goals';
import {
	listEntries,
	listGoalMetrics,
	getMetric,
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
	title: string;
	startDate: string | null;
	dueDate: string;
	done: boolean;
	status: PhaseStatus;
}

export interface GoalSummary {
	goal: Goal;
	type: GoalType;
	status: CardStatus;
	/** 0..1, null for ongoing areas. */
	progress: number | null;
	nextDeadline: string | null;
	metrics: MetricSummary[];
	phases: PhaseSummary[];
	idleDays: number | null;
}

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
	const latest = all.at(-1) ?? null;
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
	now = new Date()
): Promise<GoalSummary> {
	const noteAt = await latestNoteAt(ctx, goal.id);
	const base = {
		goal,
		type: goal.type,
		metrics: [] as MetricSummary[],
		phases: [] as PhaseSummary[]
	};

	let progress: number | null = null;
	let behind = false;
	let hasData = true;
	let lastActivity: Date | null = max([noteAt]);
	let nextDeadline: string | null = goal.targetDate;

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
		base.phases = phases.map((p) => ({
			id: p.id,
			title: p.title,
			startDate: p.startDate,
			dueDate: p.dueDate,
			done: p.completedAt !== null,
			status: phaseStatus(
				{
					startDate: p.startDate ? parseDay(p.startDate) : null,
					dueDate: parseDay(p.dueDate),
					completedAt: p.completedAt,
					progress: null
				},
				now
			)
		}));
		const done = base.phases.filter((p) => p.done).length;
		hasData = phases.length > 0;
		progress = hasData ? ratioDone(done, phases.length) : null;
		behind = base.phases.some((p) => p.status === 'late' || p.status === 'at_risk');
		lastActivity = max([lastActivity, ...phases.map((p) => p.completedAt)]);
		const open = base.phases
			.filter((p) => !p.done)
			.map((p) => p.dueDate)
			.sort();
		nextDeadline = open[0] ?? goal.targetDate;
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
		idleDays
	};
}
