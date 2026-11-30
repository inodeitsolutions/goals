import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { setLocaleCookie } from '../../../lib/server/auth/actions';
import {
	clearSessionCookie,
	invalidateOtherSessions,
	SESSION_COOKIE
} from '../../../lib/server/auth/session';
import { deleteAccount } from '../../../lib/server/repos/account';
import {
	findUserById,
	setPassword,
	setWeatherPlace,
	updateUserSettings,
	verifyPassword
} from '../../../lib/server/repos/users';
import { searchPlaces } from '../../../lib/server/weather';
import type { Actions } from './$types';

const hours = z.preprocess(
	(v) => (v === '' || v == null ? null : v),
	z.coerce
		.number()
		.min(0)
		.max(24)
		.transform((h) => Math.round(h * 60))
		.nullable()
);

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
	weekStart: z.coerce
		.number()
		.int()
		.refine((n) => n === 0 || n === 1),
	// Hours in the form, minutes in the database; empty = not set.
	capacityWeekdayMin: hours,
	capacityWeekendMin: hours
});

const placeSchema = z.object({
	label: z.string().trim().min(1).max(120),
	lat: z.coerce.number().min(-90).max(90),
	lon: z.coerce.number().min(-180).max(180)
});

export const load = () => ({ timezones: Intl.supportedValuesOf('timeZone') });

export const actions: Actions = {
	password: async ({ request, locals, cookies }) => {
		const f = await request.formData();
		const user = await findUserById(locals.user!.id);
		if (!user || !(await verifyPassword(user, String(f.get('current') ?? ''))))
			return fail(400, { passwordError: 'wrong' as const });
		const next = String(f.get('next') ?? '');
		if (next.length < 10 || next.length > 200)
			return fail(400, { passwordError: 'short' as const });
		await setPassword({ userId: user.id }, next);
		const token = cookies.get(SESSION_COOKIE);
		if (token) await invalidateOtherSessions(user.id, token);
		return { passwordChanged: true };
	},

	deleteAccount: async ({ request, locals, cookies }) => {
		const user = await findUserById(locals.user!.id);
		const password = String((await request.formData()).get('password') ?? '');
		if (!user || !(await verifyPassword(user, password))) return fail(400, { deleteError: true });
		await deleteAccount({ userId: user.id });
		clearSessionCookie(cookies);
		redirect(303, '/login');
	},

	weatherSearch: async ({ request, locals }) => {
		const query = String((await request.formData()).get('city') ?? '').trim();
		if (query.length < 2 || query.length > 80) return fail(400, { weatherError: 'none' as const });
		const places = await searchPlaces(query, locals.user!.locale === 'en' ? 'en' : 'sr');
		if (places === null) return fail(502, { weatherError: 'failed' as const });
		if (places.length === 0) return fail(404, { weatherError: 'none' as const });
		return { places };
	},

	weatherSet: async ({ request, locals }) => {
		const parsed = placeSchema.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { weatherError: 'failed' as const });
		await setWeatherPlace({ userId: locals.user!.id }, parsed.data);
	},

	weatherClear: async ({ locals }) => {
		await setWeatherPlace({ userId: locals.user!.id }, null);
	},

	save: async ({ request, locals, cookies }) => {
		const parsed = schema.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { invalid: true });
		await updateUserSettings({ userId: locals.user!.id }, parsed.data);
		setLocaleCookie(cookies, parsed.data.locale);
		return { saved: true };
	}
};
