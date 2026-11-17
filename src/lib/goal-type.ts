import { m } from '#lib/paraglide/messages.js';
import type { GoalType } from './core/types';

export const goalTypeLabel = (t: GoalType): string =>
	({
		metric: m.type_metric,
		project: m.type_project,
		area: m.type_area,
		habit: m.type_habit
	})[t]();
