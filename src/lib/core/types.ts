export type GoalType = 'metric' | 'project' | 'area' | 'habit';
export type GoalStatus = 'active' | 'completed' | 'abandoned';
export type Direction = 'up' | 'down';
export type MetricKind = 'point' | 'daily';
export type TaskStatus = 'open' | 'completed';

/** Provider-agnostic task, the only task shape the core knows about. */
export interface Task {
	id: string;
	title: string;
	status: TaskStatus;
	dueDate: string | null; // YYYY-MM-DD
	priority: 1 | 2 | 3 | 4; // 4 = highest
	completedAt: Date | null;
	containerIds: string[];
	tags: string[];
	url: string | null;
	/** Effort estimate in minutes, when the source has one. */
	durationMin?: number | null;
}

export interface MetricPoint {
	at: Date;
	value: number;
}

export type CardStatus = 'on_track' | 'behind' | 'inactive' | 'no_data';
export type PhaseStatus = 'done' | 'late' | 'at_risk' | 'on_track' | 'upcoming';
