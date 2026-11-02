import { fail, redirect } from '@sveltejs/kit';
import { hash } from '@node-rs/argon2';
import { startSession } from '../../../lib/server/auth/actions';
import { config } from '../../../lib/server/config';
import { findUserByEmail, verifyPassword } from '../../../lib/server/repos/users';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, '/');
	return { registrationEnabled: config().REGISTRATION_ENABLED };
};

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		const form = await request.formData();
		const email = String(form.get('email') ?? '');
		const password = String(form.get('password') ?? '');
		const user = await findUserByEmail(email);
		// Hash anyway when the user is unknown so response time does not reveal which emails exist.
		if (!user) await hash(password);
		if (!user || !(await verifyPassword(user, password))) return fail(400, { error: true, email });
		await startSession(cookies, user);
		redirect(303, '/');
	}
};
