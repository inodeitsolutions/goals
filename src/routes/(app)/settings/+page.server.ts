import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { setLocaleCookie } from '../../../lib/server/auth/actions';
import { db } from '../../../lib/server/db';
import { users } from '../../../lib/server/db/schema';
import type { Actions } from './$types';

const schema = z.object({
	locale: z.enum(['sr-latn', 'en']),
	timezone: z.string().refine((tz) => {
		try {
			new Intl.DateTimeFormat('en', { timeZone: tz });
			return true;
		} catch {
			return false;
		}
	}),
	weekStart: z.coerce.number().int().refine((n) => n === 0 || n === 1)
});

export const load = () => ({ timezones: Intl.supportedValuesOf('timeZone') });

export const actions: Actions = {
	default: async ({ request, locals, cookies }) => {
		const parsed = schema.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { invalid: true });
		await db.update(users).set(parsed.data).where(eq(users.id, locals.user!.id));
		setLocaleCookie(cookies, parsed.data.locale);
		return { saved: true };
	}
};
