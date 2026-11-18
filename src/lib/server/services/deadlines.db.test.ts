import { beforeAll, describe, expect, it } from 'vitest';
import type { DeadlineEvent, DeadlineProvider } from '../integrations/sdk';
import {
	addPhase,
	createGoal,
	deletePhase,
	listPhases,
	setGoalStatus,
	setPhaseCompleted,
	updatePhase
} from '../repos/goals';
import { createIntegration } from '../repos/integrations';
import { createUser } from '../repos/users';
import { pushDeadlines } from './deadlines';

/** In-memory calendar standing in for the provider. */
function fakeCalendar() {
	const events = new Map<string, DeadlineEvent>();
	let n = 0;
	const provider: DeadlineProvider = {
		upsertDeadline: async (id, e) => {
			const key = id && events.has(id) ? id : `ev${++n}`;
			events.set(key, e);
			return key;
		},
		deleteDeadline: async (id) => void events.delete(id)
	};
	return { events, provider };
}

let A: { userId: string };
let integ: string;
let goal: string;

beforeAll(async () => {
	A = {
		userId: (await createUser({ email: `dl-${Date.now()}@t.dev`, password: 'passw0rd-A!' })).id
	};
	integ = await createIntegration(A, { providerId: 'stub', label: 'cal', authType: 'oauth2' });
	goal = (await createGoal(A, { type: 'project', title: 'Exam' })).id;
	await addPhase(A, goal, { title: 'Chapter 1', dueDate: '2026-12-01' });
	await addPhase(A, goal, { title: 'Chapter 2', dueDate: '2026-12-15' });
});

describe('pushDeadlines', () => {
	it('mirrors phase deadlines and only writes what changed', async () => {
		const cal = fakeCalendar();
		expect(await pushDeadlines(A, integ, cal.provider)).toEqual({
			created: 2,
			changed: 0,
			deleted: 0
		});
		expect([...cal.events.values()].map((e) => [e.title, e.date])).toEqual([
			['Exam: Chapter 1', '2026-12-01'],
			['Exam: Chapter 2', '2026-12-15']
		]);
		// Nothing changed: nothing is written.
		expect(await pushDeadlines(A, integ, cal.provider)).toEqual({
			created: 0,
			changed: 0,
			deleted: 0
		});

		const [p1, p2] = await listPhases(A, goal);
		await updatePhase(A, p1.id, { title: 'Chapter 1', startDate: null, dueDate: '2026-12-03' });
		await setPhaseCompleted(A, p2.id, true);
		expect(await pushDeadlines(A, integ, cal.provider)).toMatchObject({ created: 0, changed: 2 });
		expect([...cal.events.values()].map((e) => [e.title, e.date])).toEqual([
			['Exam: Chapter 1', '2026-12-03'],
			['✓ Exam: Chapter 2', '2026-12-15']
		]);

		await deletePhase(A, p2.id);
		expect(await pushDeadlines(A, integ, cal.provider)).toMatchObject({ deleted: 1 });
		expect(cal.events.size).toBe(1);

		// An archived goal's deadlines leave the calendar.
		await setGoalStatus(A, goal, 'completed');
		expect(await pushDeadlines(A, integ, cal.provider)).toMatchObject({ deleted: 1 });
		expect(cal.events.size).toBe(0);
	});
});
