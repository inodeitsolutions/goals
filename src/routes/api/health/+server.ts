import { json } from '@sveltejs/kit';
import { pingDb } from '../../../lib/server/repos/users';

export async function GET() {
	try {
		await pingDb();
		return json({ status: 'ok' });
	} catch {
		return json({ status: 'error' }, { status: 503 });
	}
}
