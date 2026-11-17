import { beforeAll, describe, expect, it } from 'vitest';
import {
	addPhase,
	createGoal,
	listAreas,
	listGoals,
	listPhases,
	moveGoal,
	updateGoal,
	updatePhase
} from './goals';
import { createUser } from './users';

let A: { userId: string };
let B: { userId: string };

beforeAll(async () => {
	const stamp = Date.now();
	A = { userId: (await createUser({ email: `ga-${stamp}@t.dev`, password: 'passw0rd-A!' })).id };
	B = { userId: (await createUser({ email: `gb-${stamp}@t.dev`, password: 'passw0rd-B!' })).id };
});

describe('goal editing and ordering', () => {
	it('updates fields and lists distinct areas per user', async () => {
		const g = await createGoal(A, { type: 'project', title: 'Old', area: 'Work' });
		await updateGoal(A, g.id, { title: 'New', area: 'Health', targetDate: '2027-01-31' });
		await createGoal(A, { type: 'area', title: 'Gym', area: 'Health' });
		await createGoal(B, { type: 'area', title: 'Other user', area: 'Secret' });
		const [row] = (await listGoals(A)).filter((x) => x.id === g.id);
		expect(row).toMatchObject({ title: 'New', area: 'Health', targetDate: '2027-01-31' });
		expect(await listAreas(A)).toEqual(['Health']);
		// Another user cannot edit it.
		await updateGoal(B, g.id, { title: 'Hijack' });
		expect((await listGoals(A)).find((x) => x.id === g.id)?.title).toBe('New');
	});

	it('moves a goal past its neighbour in the same area only', async () => {
		const C = {
			userId: (await createUser({ email: `gc-${Date.now()}@t.dev`, password: 'passw0rd-C!' })).id
		};
		const a = await createGoal(C, { type: 'area', title: 'a', area: 'X' });
		const b = await createGoal(C, { type: 'area', title: 'b', area: 'Y' });
		const c = await createGoal(C, { type: 'area', title: 'c', area: 'X' });
		await moveGoal(C, c.id, 'up');
		expect((await listGoals(C)).map((g) => g.title)).toEqual(['c', 'b', 'a']);
		// Already first in its area: no change.
		await moveGoal(C, c.id, 'up');
		expect((await listGoals(C)).map((g) => g.title)).toEqual(['c', 'b', 'a']);
		await moveGoal(C, b.id, 'down');
		expect((await listGoals(C)).map((g) => g.title)).toEqual(['c', 'b', 'a']);
		await moveGoal(C, a.id, 'up');
		expect((await listGoals(C)).map((g) => g.title)).toEqual(['a', 'b', 'c']);
	});

	it('updates a phase only for its owner', async () => {
		const g = await createGoal(A, { type: 'project', title: 'P' });
		await addPhase(A, g.id, { title: 'one', dueDate: '2027-02-01' });
		const [p] = await listPhases(A, g.id);
		await updatePhase(B, p.id, { title: 'x', startDate: null, dueDate: '2030-01-01' });
		await updatePhase(A, p.id, { title: 'two', startDate: '2027-01-01', dueDate: '2027-03-01' });
		const [after] = await listPhases(A, g.id);
		expect(after).toMatchObject({ title: 'two', startDate: '2027-01-01', dueDate: '2027-03-01' });
	});
});
