import { exportUserData } from '../../../../lib/server/repos/account';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => {
	const body = await exportUserData({ userId: locals.user!.id });
	const day = new Date().toISOString().slice(0, 10);
	return new Response(JSON.stringify(body, null, 2), {
		headers: {
			'Content-Type': 'application/json; charset=utf-8',
			'Content-Disposition': `attachment; filename="goals-export-${day}.json"`,
			// Personal and health data: never store in shared caches.
			'Cache-Control': 'no-store'
		}
	});
};
