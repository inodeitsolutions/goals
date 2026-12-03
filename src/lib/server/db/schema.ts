import {
	boolean,
	date,
	decimal,
	index,
	int,
	mysqlTable,
	smallint,
	text,
	tinyint,
	uniqueIndex,
	varchar
} from 'drizzle-orm/mysql-core';
import type { Direction, GoalStatus, GoalType, MetricKind, TaskStatus } from '../../core/types';
import { createdAt, idRef, jsonText, pk, utc } from './columns';

// Every table except `users` carries `user_id` (enforced by a schema test).
const userId = () =>
	idRef('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' });

export const users = mysqlTable('users', {
	id: pk(),
	email: varchar('email', { length: 255 }).notNull().unique(),
	passwordHash: varchar('password_hash', { length: 255 }).notNull(),
	locale: varchar('locale', { length: 10 }).notNull().default('sr-latn'),
	timezone: varchar('timezone', { length: 64 }).notNull().default('Europe/Belgrade'),
	weekStart: tinyint('week_start').notNull().default(1), // 1 = Monday
	// Minutes per day available for tasks; null = not set (no capacity shown).
	capacityWeekdayMin: smallint('capacity_weekday_min'),
	capacityWeekendMin: smallint('capacity_weekend_min'),
	// Place for the weather forecast: a label plus coordinates rounded to 0.01 degrees.
	weatherPlace: varchar('weather_place', { length: 120 }),
	weatherLat: decimal('weather_lat', { precision: 6, scale: 2 }),
	weatherLon: decimal('weather_lon', { precision: 6, scale: 2 }),
	createdAt: createdAt()
});

export const sessions = mysqlTable(
	'sessions',
	{
		id: varchar('id', { length: 64 }).primaryKey(), // sha256 hex of the cookie token
		userId: userId(),
		expiresAt: utc('expires_at').notNull()
	},
	(t) => [index('sessions_user_idx').on(t.userId)]
);

export const goals = mysqlTable(
	'goals',
	{
		id: pk(),
		userId: userId(),
		type: varchar('type', { length: 16 }).$type<GoalType>().notNull(),
		status: varchar('status', { length: 16 }).$type<GoalStatus>().notNull().default('active'),
		title: varchar('title', { length: 255 }).notNull(),
		description: text('description'),
		why: text('why'),
		area: varchar('area', { length: 64 }), // free-text life area used to group the dashboard
		startDate: date('start_date', { mode: 'string' }),
		targetDate: date('target_date', { mode: 'string' }),
		inactivityDays: int('inactivity_days').notNull().default(7),
		weeklyTarget: tinyint('weekly_target'), // habit goals: check-ins per week
		completedAt: utc('completed_at'),
		sortOrder: int('sort_order').notNull().default(0),
		createdAt: createdAt()
	},
	(t) => [index('goals_user_status_idx').on(t.userId, t.status)]
);

export const goalPhases = mysqlTable(
	'goal_phases',
	{
		id: pk(),
		userId: userId(),
		goalId: idRef('goal_id')
			.notNull()
			.references(() => goals.id, { onDelete: 'cascade' }),
		title: varchar('title', { length: 255 }).notNull(),
		startDate: date('start_date', { mode: 'string' }),
		dueDate: date('due_date', { mode: 'string' }).notNull(),
		completedAt: utc('completed_at'),
		sortOrder: int('sort_order').notNull().default(0)
	},
	(t) => [index('phases_goal_idx').on(t.goalId)]
);

export const metricGroups = mysqlTable('metric_groups', {
	id: pk(),
	userId: userId(),
	catalogGroup: varchar('catalog_group', { length: 32 }), // e.g. 'bp'
	name: varchar('name', { length: 255 }).notNull()
});

export const metrics = mysqlTable(
	'metrics',
	{
		id: pk(),
		userId: userId(),
		catalogKey: varchar('catalog_key', { length: 64 }), // null for custom metrics
		name: varchar('name', { length: 255 }).notNull(),
		unit: varchar('unit', { length: 32 }).notNull().default(''),
		decimals: tinyint('decimals').notNull().default(1),
		kind: varchar('kind', { length: 16 }).$type<MetricKind>().notNull().default('point'),
		groupId: idRef('group_id').references(() => metricGroups.id, { onDelete: 'set null' }),
		isSensitive: boolean('is_sensitive').notNull().default(true),
		// Hidden metrics keep their entries and keep syncing; they are only left out of lists.
		hidden: boolean('hidden').notNull().default(false),
		createdAt: createdAt()
	},
	(t) => [uniqueIndex('metrics_user_catalog_uq').on(t.userId, t.catalogKey)]
);

export const goalMetrics = mysqlTable(
	'goal_metrics',
	{
		id: pk(),
		userId: userId(),
		goalId: idRef('goal_id')
			.notNull()
			.references(() => goals.id, { onDelete: 'cascade' }),
		metricId: idRef('metric_id')
			.notNull()
			.references(() => metrics.id, { onDelete: 'cascade' }),
		startValue: decimal('start_value', { precision: 14, scale: 4 }).notNull(),
		targetValue: decimal('target_value', { precision: 14, scale: 4 }).notNull(),
		direction: varchar('direction', { length: 4 }).$type<Direction>().notNull(),
		targetDate: date('target_date', { mode: 'string' })
	},
	(t) => [uniqueIndex('goal_metrics_uq').on(t.goalId, t.metricId)]
);

export const integrations = mysqlTable(
	'integrations',
	{
		id: pk(),
		userId: userId(),
		providerId: varchar('provider_id', { length: 64 }).notNull(),
		label: varchar('label', { length: 255 }).notNull(),
		authType: varchar('auth_type', { length: 16 }).notNull(),
		config: jsonText<Record<string, unknown>>('config').notNull(),
		credentialsEnc: text('credentials_enc'),
		enabled: boolean('enabled').notNull().default(true),
		syncIntervalMin: int('sync_interval_min').notNull().default(15),
		syncCursor: text('sync_cursor'),
		nextSyncAt: utc('next_sync_at'),
		leaseUntil: utc('lease_until'),
		failureCount: int('failure_count').notNull().default(0),
		lastSyncAt: utc('last_sync_at'),
		lastError: text('last_error'),
		createdAt: createdAt()
	},
	(t) => [
		index('integrations_user_idx').on(t.userId),
		index('integrations_due_idx').on(t.nextSyncAt)
	]
);

export const metricEntries = mysqlTable(
	'metric_entries',
	{
		id: pk(),
		userId: userId(),
		metricId: idRef('metric_id')
			.notNull()
			.references(() => metrics.id, { onDelete: 'cascade' }),
		integrationId: idRef('integration_id')
			.notNull()
			.references(() => integrations.id, { onDelete: 'cascade' }),
		measuredAt: utc('measured_at').notNull(),
		value: decimal('value', { precision: 14, scale: 4 }).notNull(),
		note: text('note'),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('entries_dedupe_uq').on(t.metricId, t.measuredAt, t.integrationId),
		index('entries_metric_time_idx').on(t.metricId, t.measuredAt)
	]
);

export const goalNotes = mysqlTable(
	'goal_notes',
	{
		id: pk(),
		userId: userId(),
		goalId: idRef('goal_id')
			.notNull()
			.references(() => goals.id, { onDelete: 'cascade' }),
		body: text('body').notNull(),
		createdAt: createdAt()
	},
	(t) => [index('notes_goal_idx').on(t.goalId)]
);

// One row per day a habit goal was done (date in the user's zone).
export const habitCheckins = mysqlTable(
	'habit_checkins',
	{
		id: pk(),
		userId: userId(),
		goalId: idRef('goal_id')
			.notNull()
			.references(() => goals.id, { onDelete: 'cascade' }),
		day: date('day', { mode: 'string' }).notNull(),
		createdAt: createdAt()
	},
	(t) => [uniqueIndex('habit_checkins_uq').on(t.goalId, t.day)]
);

export const syncRuns = mysqlTable(
	'sync_runs',
	{
		id: pk(),
		userId: userId(),
		integrationId: idRef('integration_id')
			.notNull()
			.references(() => integrations.id, { onDelete: 'cascade' }),
		startedAt: utc('started_at').notNull(),
		finishedAt: utc('finished_at'),
		status: varchar('status', { length: 16 }).notNull(), // running|ok|error
		stats: jsonText<Record<string, number>>('stats'),
		error: text('error')
	},
	(t) => [index('sync_runs_integration_idx').on(t.integrationId, t.startedAt)]
);

export const externalRefs = mysqlTable(
	'external_refs',
	{
		id: pk(),
		userId: userId(),
		integrationId: idRef('integration_id')
			.notNull()
			.references(() => integrations.id, { onDelete: 'cascade' }),
		entityType: varchar('entity_type', { length: 32 }).notNull(),
		externalId: varchar('external_id', { length: 191 }).notNull(),
		internalId: idRef('internal_id').notNull(),
		externalVersion: varchar('external_version', { length: 191 })
	},
	(t) => [uniqueIndex('external_refs_uq').on(t.integrationId, t.entityType, t.externalId)]
);

export const tasks = mysqlTable(
	'tasks',
	{
		id: pk(),
		userId: userId(),
		integrationId: idRef('integration_id')
			.notNull()
			.references(() => integrations.id, { onDelete: 'cascade' }),
		title: varchar('title', { length: 1024 }).notNull(),
		description: text('description'),
		status: varchar('status', { length: 16 }).$type<TaskStatus>().notNull().default('open'),
		dueDate: date('due_date', { mode: 'string' }),
		priority: tinyint('priority').notNull().default(1),
		durationMin: int('duration_min'), // effort estimate from the provider
		containerIds: jsonText<string[]>('container_ids').notNull(),
		tags: jsonText<string[]>('tags').notNull(),
		url: varchar('url', { length: 1024 }),
		completedAt: utc('completed_at'),
		deletedAt: utc('deleted_at')
	},
	(t) => [index('tasks_user_status_idx').on(t.userId, t.status)]
);

export const externalContainers = mysqlTable(
	'external_containers',
	{
		id: pk(),
		userId: userId(),
		integrationId: idRef('integration_id')
			.notNull()
			.references(() => integrations.id, { onDelete: 'cascade' }),
		externalId: varchar('external_id', { length: 191 }).notNull(),
		kind: varchar('kind', { length: 32 }).notNull(), // project|section|label
		name: varchar('name', { length: 255 }).notNull(),
		parentExternalId: varchar('parent_external_id', { length: 191 })
	},
	(t) => [uniqueIndex('containers_uq').on(t.integrationId, t.kind, t.externalId)]
);

export const linkRules = mysqlTable(
	'link_rules',
	{
		id: pk(),
		userId: userId(),
		goalId: idRef('goal_id')
			.notNull()
			.references(() => goals.id, { onDelete: 'cascade' }),
		phaseId: idRef('phase_id').references(() => goalPhases.id, { onDelete: 'cascade' }),
		integrationId: idRef('integration_id')
			.notNull()
			.references(() => integrations.id, { onDelete: 'cascade' }),
		ruleType: varchar('rule_type', { length: 64 }).notNull(),
		params: jsonText<Record<string, unknown>>('params').notNull()
	},
	(t) => [index('link_rules_goal_idx').on(t.goalId)]
);

export const goalTaskLinks = mysqlTable(
	'goal_task_links',
	{
		id: pk(),
		userId: userId(),
		goalId: idRef('goal_id')
			.notNull()
			.references(() => goals.id, { onDelete: 'cascade' }),
		phaseId: idRef('phase_id').references(() => goalPhases.id, { onDelete: 'cascade' }),
		taskId: idRef('task_id')
			.notNull()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		viaRuleId: idRef('via_rule_id')
	},
	(t) => [index('gtl_goal_idx').on(t.goalId), index('gtl_task_idx').on(t.taskId)]
);

export const weeklyReviews = mysqlTable(
	'weekly_reviews',
	{
		id: pk(),
		userId: userId(),
		weekStart: date('week_start', { mode: 'string' }).notNull(),
		completedAt: utc('completed_at'),
		notes: text('notes')
	},
	(t) => [uniqueIndex('reviews_user_week_uq').on(t.userId, t.weekStart)]
);

export const weeklyReviewItems = mysqlTable(
	'weekly_review_items',
	{
		id: pk(),
		userId: userId(),
		reviewId: idRef('review_id')
			.notNull()
			.references(() => weeklyReviews.id, { onDelete: 'cascade' }),
		goalId: idRef('goal_id')
			.notNull()
			.references(() => goals.id, { onDelete: 'cascade' }),
		snapshot: jsonText<Record<string, unknown>>('snapshot').notNull(),
		focus: text('focus')
	},
	(t) => [uniqueIndex('review_items_uq').on(t.reviewId, t.goalId)]
);

export const quarterlyReviews = mysqlTable(
	'quarterly_reviews',
	{
		id: pk(),
		userId: userId(),
		quarterStart: date('quarter_start', { mode: 'string' }).notNull(),
		completedAt: utc('completed_at'),
		notes: text('notes')
	},
	(t) => [uniqueIndex('qreviews_user_quarter_uq').on(t.userId, t.quarterStart)]
);

export const quarterlyReviewItems = mysqlTable(
	'quarterly_review_items',
	{
		id: pk(),
		userId: userId(),
		reviewId: idRef('review_id')
			.notNull()
			.references(() => quarterlyReviews.id, { onDelete: 'cascade' }),
		goalId: idRef('goal_id')
			.notNull()
			.references(() => goals.id, { onDelete: 'cascade' }),
		snapshot: jsonText<Record<string, unknown>>('snapshot').notNull(),
		/** What the user means to do with the goal next quarter. */
		intention: text('intention')
	},
	(t) => [uniqueIndex('qreview_items_uq').on(t.reviewId, t.goalId)]
);

/** Day counters ("no alcohol"): days since `start_date`; a restart keeps the longest run. */
export const dayCounters = mysqlTable(
	'day_counters',
	{
		id: pk(),
		userId: userId(),
		title: varchar('title', { length: 120 }).notNull(),
		/** First day of the current run. */
		startDate: date('start_date', { mode: 'string' }).notNull(),
		/** Longest finished run in days; the current run is compared when read. */
		bestDays: int('best_days').notNull().default(0),
		createdAt: createdAt()
	},
	(t) => [index('day_counters_user_idx').on(t.userId)]
);
