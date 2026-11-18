import type { z } from 'zod';
import type { Task } from '../../core/types';

export type Capability = 'tasks' | 'metrics' | 'calendar';
export type AuthType = 'none' | 'api_token' | 'oauth2';

/** A task as reported by a provider, before it is stored. `externalId` is the provider's own id. */
export interface TaskInput extends Omit<Task, 'id'> {
	externalId: string;
	description?: string;
	externalVersion?: string;
}

export interface ContainerInput {
	externalId: string;
	kind: string; // provider-defined: project, section, label, epic...
	name: string;
	parentExternalId?: string;
}

export interface TaskDraft {
	title: string;
	description?: string;
	dueDate?: string | null;
	priority?: 1 | 2 | 3 | 4;
	/** Filled by RuleTypeDef.applyToNewTask so the new task lands where the goal's rules look. */
	containerIds: string[];
	tags: string[];
}

export interface TaskSyncResult {
	upserts: TaskInput[];
	deletedExternalIds: string[];
	/** Projects/labels/sections seen in this sync (upserted), used by the rule pickers. */
	containers: ContainerInput[];
	deletedContainers: { kind: string; externalId: string }[];
	/**
	 * True when `upserts` is the complete set of OPEN tasks (a first/full sync). The runner then
	 * soft-deletes open tasks that are missing from it. Completed tasks are never removed this way.
	 */
	fullSnapshot: boolean;
	nextCursor: string | null;
}

/** Thrown by providers; the runner turns these into retry/backoff decisions. */
export class ProviderAuthError extends Error {
	constructor(message = 'authentication failed') {
		super(message);
	}
}
export class ProviderRateLimitError extends Error {
	constructor(public retryAfterSec: number) {
		super(`rate limited, retry after ${retryAfterSec}s`);
	}
}

/** The task repeats at the provider; changing its date from here would drop the recurrence. */
export class ProviderRecurringError extends Error {
	constructor() {
		super('recurring task');
	}
}

export interface TaskProvider {
	syncTasks(cursor: string | null): Promise<TaskSyncResult>;
	createTask?(draft: TaskDraft): Promise<TaskInput>;
	completeTask?(externalId: string): Promise<void>;
	/** Sets (or clears, with null) the due day; keeps a time of day the task already has. */
	rescheduleTask?(externalId: string, dueDate: string | null): Promise<void>;
	/** Sets (or clears, with null) the effort estimate in minutes. */
	setTaskDuration?(externalId: string, minutes: number | null): Promise<void>;
}

export interface MetricEntryInput {
	/** Catalog key (e.g. body.weight); the importer maps it to the user's metric. */
	catalogKey: string;
	measuredAt: Date;
	value: number;
	/** Stable id so a repeated import is idempotent. */
	externalId: string;
	note?: string;
}

export interface UploadPreview {
	entries: MetricEntryInput[];
	skippedRows: number;
	warnings: string[];
}

export interface MetricProvider {
	/** Pull: fetch measurements for a period (devices / APIs). */
	fetchEntries?(range: { from: Date; to: Date }): Promise<MetricEntryInput[]>;
	/** Push: parse a user-supplied file (CSV). The UI only offers upload when this exists. */
	parseUpload?(file: { name: string; text: string }, opts: { timezone: string }): UploadPreview;
}

export interface CalendarEvent {
	externalId: string;
	title: string;
	start: Date;
	end: Date;
}

export interface CalendarProvider {
	listEvents(range: { from: Date; to: Date }): Promise<CalendarEvent[]>;
	createEvent?(event: Omit<CalendarEvent, 'externalId'>): Promise<CalendarEvent>;
}

/** A dated milestone the app writes out (today: a phase deadline). Keyed by the app's own id. */
export interface DeadlineEvent {
	key: string;
	title: string;
	/** All-day, `YYYY-MM-DD`. */
	date: string;
	done: boolean;
	/** Optional link back into the app. */
	url?: string;
}

/** Push side of a calendar: the core diffs and calls these; the provider only talks HTTP. */
export interface DeadlineProvider {
	/**
	 * Creates the event (existingId null) or updates it, returning its external id. When the
	 * existing event is gone at the provider, a new one is created and its id returned.
	 */
	upsertDeadline(existingId: string | null, event: DeadlineEvent): Promise<string>;
	/** Removes an event; one that is already gone is not an error. */
	deleteDeadline(externalId: string): Promise<void>;
}

/** OAuth 2 authorization-code flow, driven by the generic /integrations/oauth routes. */
export interface OAuthSpec {
	/** False when the server lacks the client id/secret; the provider is then not offered. */
	configured(): boolean;
	authorizeUrl(args: { redirectUri: string; state: string }): string;
	/** Trades the code for the credentials to store (encrypted); may set up provider-side state. */
	exchangeCode(args: {
		code: string;
		redirectUri: string;
		timezone: string;
	}): Promise<Record<string, string>>;
}

/** A way a goal (or phase) can be bound to this provider's objects. Defined by the provider. */
export type RuleInput =
	/** Pick one of the provider's synced containers (project, label, section...) */
	| { kind: 'container'; param: string; containerKind: string }
	/** Pick one synced task */
	| { kind: 'task'; param: string };

export interface RuleTypeDef<P = Record<string, unknown>> {
	id: string;
	/** Drives the generic picker UI; the core has no idea what a "project" is. */
	input: RuleInput;
	paramsSchema: z.ZodType<P>;
	describe(params: P): string;
	match(task: Task, params: P): boolean;
	/** Make a newly created task satisfy this rule (e.g. put it in the project). */
	applyToNewTask?(params: P, draft: TaskDraft): TaskDraft;
}

export interface IntegrationManifest {
	id: string;
	name: string;
	version: string;
	capabilities: Capability[];
	auth: { type: AuthType };
	configSchema: z.ZodType<Record<string, unknown>>;
	taskFeatures?: { create: boolean; complete: boolean; reschedule?: boolean; estimate?: boolean };
	// Heterogeneous param types per rule, so the list is erased to `any` at this boundary.
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	ruleTypes: RuleTypeDef<any>[];
	/** Minutes between scheduled syncs for token accounts (default 15). */
	syncIntervalMin?: number;
	/** True when the provider can parse uploaded files (shows "Upload" in the UI). */
	supportsUpload?: boolean;
	/** Required when `auth.type` is oauth2. */
	oauth?: OAuthSpec;
}

export interface ProviderContext {
	config: Record<string, unknown>;
	/** Decrypted secret(s); null for `auth: none`. Never log or return to the client. */
	credentials: Record<string, string> | null;
	timezone: string;
	/** Persists refreshed credentials (e.g. a new OAuth access token), encrypted. */
	saveCredentials?(credentials: Record<string, string>): Promise<void>;
}

export interface ProviderInstance {
	/** Cheap authenticated call used when adding an account. Throw ProviderAuthError if invalid. */
	verify?(): Promise<void>;
	tasks?: TaskProvider;
	metrics?: MetricProvider;
	calendar?: CalendarProvider;
	deadlines?: DeadlineProvider;
}

export interface IntegrationModule {
	manifest: IntegrationManifest;
	createProvider(ctx: ProviderContext): ProviderInstance;
}

/** What the UI is allowed to see about an integration type (no functions, no secrets). */
export interface PublicManifest {
	id: string;
	name: string;
	version: string;
	capabilities: Capability[];
	authType: AuthType;
	taskFeatures: { create: boolean; complete: boolean; reschedule?: boolean; estimate?: boolean };
	ruleTypes: { id: string; input: RuleInput }[];
	canUpload: boolean;
}
