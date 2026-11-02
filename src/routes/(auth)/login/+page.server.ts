import { fail, redirect } from '@sveltejs/kit';
import { hash } from '@node-rs/argon2';
import { startSession } from '../../../lib/server/auth/actions';
import { clientIp } from '../../../lib/server/client-ip';
import { config } from '../../../lib/server/config';
import { loginByEmail, loginByIp } from '../../../lib/server/rate-limit';
import { findUserByEmail, verifyPassword } from '../../../lib/server/repos/users';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, '/');
	return { registrationEnabled: config().REGISTRATION_ENABLED };
};

export const actions: Actions = {
	default: async (event) => {
		const { request, cookies } = event;
		const form = await request.formData();
		const email = String(form.get('email') ?? '');
		const password = String(form.get('password') ?? '');
		const ipKey = clientIp(event);
		const emailKey = email.trim().toLowerCase();
		// Checked before hashing, so a flood cannot also burn CPU on argon2.
		const blocked = [loginByIp.check(ipKey), loginByEmail.check(emailKey)].find((r) => !r.ok);
		if (blocked)
			return fail(429, { limited: Math.max(1, Math.ceil(blocked.retryAfterSec / 60)), email });
		const user = await findUserByEmail(email);
		// Hash anyway when the user is unknown so response time does not reveal which emails exist.
		if (!user) await hash(password);
		if (!user || !(await verifyPassword(user, password))) {
			loginByIp.hit(ipKey);
			loginByEmail.hit(emailKey);
			return fail(400, { error: true, email });
		}
		loginByEmail.reset(emailKey);
		await startSession(cookies, user);
		redirect(303, '/');
	}
};
