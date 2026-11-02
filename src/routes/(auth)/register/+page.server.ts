import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { startSession } from '../../../lib/server/auth/actions';
import { clientIp } from '../../../lib/server/client-ip';
import { config } from '../../../lib/server/config';
import { registerByIp } from '../../../lib/server/rate-limit';
import { createUser, findUserByEmail } from '../../../lib/server/repos/users';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, '/');
	if (!config().REGISTRATION_ENABLED) redirect(303, '/login');
};

const schema = z.object({ email: z.email(), password: z.string().min(10).max(200) });

export const actions: Actions = {
	default: async (event) => {
		const { request, cookies } = event;
		if (!config().REGISTRATION_ENABLED) return fail(403, { disabled: true });
		const ip = clientIp(event);
		if (!registerByIp.check(ip).ok) return fail(429, { limited: true });
		registerByIp.hit(ip);
		const form = await request.formData();
		const parsed = schema.safeParse({ email: form.get('email'), password: form.get('password') });
		if (!parsed.success)
			return fail(400, { weakPassword: true, email: String(form.get('email') ?? '') });
		if (await findUserByEmail(parsed.data.email))
			return fail(400, { exists: true, email: parsed.data.email });
		const user = await createUser(parsed.data);
		await startSession(cookies, user);
		redirect(303, '/');
	}
};
