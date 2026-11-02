import type { z } from 'zod';
import type { Task } from '../../core/types';

export type Capability = 'tasks' | 'metrics' | 'calendar';
export type AuthType = 'none' | 'api_token' | 'oauth2';

/** A task as reported by a provider, before it is stored. `externalId` is the provider's own id. */
export interface TaskInput extends Omit<Task, 'id'> {
	externalId: string;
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
	nextCursor: string | null;
}

export interface TaskProvider {
	listContainers(): Promise<ContainerInput[]>;
	syncTasks(cursor: string | null): Promise<TaskSyncResult>;
	createTask?(draft: TaskDraft): Promise<TaskInput>;
	completeTask?(externalId: string): Promise<void>;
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

/** A way a goal (or phase) can be bound to this provider's objects. Defined by the provider. */
export interface RuleTypeDef<P = Record<string, unknown>> {
	id: string;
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
	taskFeatures?: { create: boolean; complete: boolean };
	// Heterogeneous param types per rule, so the list is erased to `any` at this boundary.
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	ruleTypes: RuleTypeDef<any>[];
	/** True when the provider can parse uploaded files (shows "Upload" in the UI). */
	supportsUpload?: boolean;
}

export interface ProviderContext {
	config: Record<string, unknown>;
	/** Decrypted secret(s); null for `auth: none`. Never log or return to the client. */
	credentials: Record<string, string> | null;
	timezone: string;
}

export interface ProviderInstance {
	tasks?: TaskProvider;
	metrics?: MetricProvider;
	calendar?: CalendarProvider;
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
	taskFeatures: { create: boolean; complete: boolean };
	ruleTypeIds: string[];
	canUpload: boolean;
}
