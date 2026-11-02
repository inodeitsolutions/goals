import { listGoals } from '../../../lib/server/repos/goals';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const ctx = { userId: locals.user!.id };
	const [completed, abandoned] = await Promise.all([
		listGoals(ctx, { statuses: ['completed'] }),
		listGoals(ctx, { statuses: ['abandoned'] })
	]);
	const slim = (g: (typeof completed)[number]) => ({
		id: g.id,
		title: g.title,
		type: g.type,
		closedAt: g.completedAt
	});
	return { completed: completed.map(slim), abandoned: abandoned.map(slim) };
};
