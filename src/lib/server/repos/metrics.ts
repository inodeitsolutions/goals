import { and, asc, desc, eq, gte, inArray, lt } from 'drizzle-orm';
import { db } from '../db';
import { goalMetrics, metricEntries, metricGroups, metrics } from '../db/schema';
import { catalogEntry, METRIC_CATALOG } from '../../core/metric-catalog';
import type { Direction, MetricKind } from '../../core/types';
import { toDecimal } from './format';
import { getGoal } from './goals';
import { ensureLocalIntegration, getIntegration } from './integrations';
import { NotFoundError, owned, withOwner, type UserContext } from './scope';

export type Metric = typeof metrics.$inferSelect;
export type MetricGroup = typeof metricGroups.$inferSelect;
export type GoalMetric = typeof goalMetrics.$inferSelect;
export type Entry = typeof metricEntries.$inferSelect;

export interface CustomMetricInput {
	name: string;
	unit: string;
	decimals?: number;
	kind?: MetricKind;
	isSensitive?: boolean;
}

export async function getMetric(ctx: UserContext, id: string): Promise<Metric | undefined> {
	const [m] = await db
		.select()
		.from(metrics)
		.where(owned(ctx, metrics, eq(metrics.id, id)));
	return m;
}

export async function listMetrics(ctx: UserContext): Promise<Metric[]> {
	return db.select().from(metrics).where(owned(ctx, metrics)).orderBy(asc(metrics.name));
}

export async function listGroups(ctx: UserContext): Promise<MetricGroup[]> {
	return db.select().from(metricGroups).where(owned(ctx, metricGroups));
}

export async function createCustomMetric(
	ctx: UserContext,
	input: CustomMetricInput
): Promise<Metric> {
	const [res] = await db
		.insert(metrics)
		.values(withOwner(ctx, { ...input, isSensitive: input.isSensitive ?? false }))
		.$returningId();
	return (await getMetric(ctx, res.id))!;
}

/**
 * Instantiates a catalog metric for the user (idempotent). Grouped metrics (blood pressure)
 * share one `metric_groups` row so the UI can show them together.
 * `names` maps catalog key -> localized display name resolved by the caller.
 */
export async function ensureCatalogMetric(
	ctx: UserContext,
	key: string,
	names: { metric: string; group?: string }
): Promise<Metric> {
	const entry = catalogEntry(key);
	if (!entry) throw new NotFoundError(`catalog metric ${key}`);
	const [existing] = await db
		.select()
		.from(metrics)
		.where(owned(ctx, metrics, eq(metrics.catalogKey, key)));
	if (existing) return existing;

	let groupId: string | null = null;
	if (entry.group) {
		const [g] = await db
			.select()
			.from(metricGroups)
			.where(owned(ctx, metricGroups, eq(metricGroups.catalogGroup, entry.group)));
		if (g) groupId = g.id;
		else {
			const [res] = await db
				.insert(metricGroups)
				.values(withOwner(ctx, { catalogGroup: entry.group, name: names.group ?? entry.group }))
				.$returningId();
			groupId = res.id;
		}
	}
	const [res] = await db
		.insert(metrics)
		.values(
			withOwner(ctx, {
				catalogKey: key,
				name: names.metric,
				unit: entry.unit,
				decimals: entry.decimals,
				kind: entry.kind,
				groupId,
				isSensitive: true
			})
		)
		.$returningId();
	return (await getMetric(ctx, res.id))!;
}

/**
 * Hides a metric from lists (or shows it again). Entries stay and synced data keeps arriving.
 * A grouped metric (blood pressure) is hidden together with the rest of its group.
 */
export async function setMetricHidden(
	ctx: UserContext,
	id: string,
	hidden: boolean
): Promise<void> {
	const metric = await getMetric(ctx, id);
	if (!metric) throw new NotFoundError('metric');
	await db
		.update(metrics)
		.set({ hidden })
		.where(
			owned(
				ctx,
				metrics,
				metric.groupId ? eq(metrics.groupId, metric.groupId) : eq(metrics.id, metric.id)
			)
		);
}

export const catalogKeys = METRIC_CATALOG.map((m) => m.key);

// --- entries ---

export async function addEntry(
	ctx: UserContext,
	input: { metricId: string; value: number | string; measuredAt?: Date; note?: string | null }
): Promise<void> {
	const metric = await getMetric(ctx, input.metricId);
	if (!metric) throw new NotFoundError('metric');
	const local = await ensureLocalIntegration(ctx);
	await db.insert(metricEntries).values(
		withOwner(ctx, {
			metricId: metric.id,
			integrationId: local.id,
			measuredAt: input.measuredAt ?? new Date(),
			value: toDecimal(input.value),
			note: input.note ?? null
		})
	);
}

export async function deleteEntry(ctx: UserContext, id: string): Promise<void> {
	await db.delete(metricEntries).where(owned(ctx, metricEntries, eq(metricEntries.id, id)));
}

export async function listEntries(
	ctx: UserContext,
	metricId: string,
	opts: { since?: Date; until?: Date; limit?: number } = {}
): Promise<Entry[]> {
	const conds = [eq(metricEntries.metricId, metricId)];
	if (opts.since) conds.push(gte(metricEntries.measuredAt, opts.since));
	if (opts.until) conds.push(lt(metricEntries.measuredAt, opts.until)); // exclusive
	const q = db
		.select()
		.from(metricEntries)
		.where(owned(ctx, metricEntries, and(...conds)))
		.orderBy(asc(metricEntries.measuredAt));
	return opts.limit ? q.limit(opts.limit) : q;
}

/** The latest entry, or the latest one strictly before `before`. */
export async function latestEntry(
	ctx: UserContext,
	metricId: string,
	before?: Date
): Promise<Entry | undefined> {
	const conds = [eq(metricEntries.metricId, metricId)];
	if (before) conds.push(lt(metricEntries.measuredAt, before));
	const [e] = await db
		.select()
		.from(metricEntries)
		.where(owned(ctx, metricEntries, and(...conds)))
		.orderBy(desc(metricEntries.measuredAt))
		.limit(1);
	return e;
}

export async function latestEntries(
	ctx: UserContext,
	metricIds: string[]
): Promise<Map<string, Entry>> {
	const out = new Map<string, Entry>();
	for (const id of metricIds) {
		const e = await latestEntry(ctx, id);
		if (e) out.set(id, e);
	}
	return out;
}

// --- goal <-> metric ---

export async function listGoalMetrics(ctx: UserContext, goalId: string): Promise<GoalMetric[]> {
	return db
		.select()
		.from(goalMetrics)
		.where(owned(ctx, goalMetrics, eq(goalMetrics.goalId, goalId)));
}

export async function listGoalMetricsFor(
	ctx: UserContext,
	goalIds: string[]
): Promise<GoalMetric[]> {
	if (goalIds.length === 0) return [];
	return db
		.select()
		.from(goalMetrics)
		.where(owned(ctx, goalMetrics, inArray(goalMetrics.goalId, goalIds)));
}

export async function linkMetricToGoal(
	ctx: UserContext,
	input: {
		goalId: string;
		metricId: string;
		startValue: number | string;
		targetValue: number | string;
		direction: Direction;
		targetDate?: string | null;
	}
): Promise<void> {
	// Both foreign ids must belong to the caller, otherwise user A could attach user B's metric.
	if (!(await getGoal(ctx, input.goalId))) throw new NotFoundError('goal');
	if (!(await getMetric(ctx, input.metricId))) throw new NotFoundError('metric');
	await db.insert(goalMetrics).values(
		withOwner(ctx, {
			goalId: input.goalId,
			metricId: input.metricId,
			startValue: toDecimal(input.startValue),
			targetValue: toDecimal(input.targetValue),
			direction: input.direction,
			targetDate: input.targetDate ?? null
		})
	);
}

export async function unlinkMetric(ctx: UserContext, goalMetricId: string): Promise<void> {
	await db.delete(goalMetrics).where(owned(ctx, goalMetrics, eq(goalMetrics.id, goalMetricId)));
}

// --- bulk import ---

export interface ImportRow {
	catalogKey: string;
	measuredAt: Date;
	value: number;
	note?: string;
}

export interface ImportStats {
	inserted: number;
	updated: number;
	unchanged: number;
}

const CHUNK = 500;

/**
 * Idempotent bulk import for a file/API integration: a row is identified by
 * (metric, measuredAt, integration). Re-importing the same data changes nothing; a changed
 * value for the same instant is updated. Metrics are created from the catalog on first use.
 */
export async function importEntries(
	ctx: UserContext,
	integrationId: string,
	rows: ImportRow[],
	names: (catalogKey: string) => { metric: string; group?: string }
): Promise<ImportStats> {
	if (!(await getIntegration(ctx, integrationId))) throw new NotFoundError('integration');
	const stats: ImportStats = { inserted: 0, updated: 0, unchanged: 0 };

	const byKey = new Map<string, ImportRow[]>();
	for (const r of rows) byKey.set(r.catalogKey, [...(byKey.get(r.catalogKey) ?? []), r]);

	for (const [key, list] of byKey) {
		const metric = await ensureCatalogMetric(ctx, key, names(key));
		const existing = await db
			.select({ id: metricEntries.id, at: metricEntries.measuredAt, value: metricEntries.value })
			.from(metricEntries)
			.where(
				owned(
					ctx,
					metricEntries,
					and(eq(metricEntries.metricId, metric.id), eq(metricEntries.integrationId, integrationId))
				)
			);
		const known = new Map(existing.map((e) => [e.at.getTime(), e]));

		const fresh: ImportRow[] = [];
		const seen = new Set<number>();
		for (const r of list) {
			const t = r.measuredAt.getTime();
			if (seen.has(t)) continue; // duplicate instant inside the file: first one wins
			seen.add(t);
			const old = known.get(t);
			if (!old) fresh.push(r);
			else if (Number(old.value) === Number(toDecimal(r.value))) stats.unchanged++;
			else {
				await db
					.update(metricEntries)
					.set({ value: toDecimal(r.value), note: r.note ?? null })
					.where(owned(ctx, metricEntries, eq(metricEntries.id, old.id)));
				stats.updated++;
			}
		}
		for (let i = 0; i < fresh.length; i += CHUNK) {
			await db.insert(metricEntries).values(
				fresh.slice(i, i + CHUNK).map((r) =>
					withOwner(ctx, {
						metricId: metric.id,
						integrationId,
						measuredAt: r.measuredAt,
						value: toDecimal(r.value),
						note: r.note ?? null
					})
				)
			);
		}
		stats.inserted += fresh.length;
	}
	return stats;
}
