import { counterState, type CounterState } from '../../core/counters';
import { listCounters } from '../repos/counters';
import type { UserContext } from '../repos/scope';

export type CounterView = CounterState & { id: string; title: string; startDate: string };

/** The user's day counters with their state on `today` (a date in the user's zone). */
export async function counterViews(ctx: UserContext, today: string): Promise<CounterView[]> {
	return (await listCounters(ctx)).map((c) => ({
		id: c.id,
		title: c.title,
		startDate: c.startDate,
		...counterState(c.startDate, c.bestDays, today)
	}));
}
