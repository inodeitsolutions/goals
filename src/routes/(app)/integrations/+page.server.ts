import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import * as messages from '#lib/paraglide/messages.js';
import { catalogLabel } from '../../../lib/metric-labels';
import {
	getModule,
	listModules,
	toPublicManifest
} from '../../../lib/server/integrations/registry';
import { UnrecognizedFormatError } from '../../../lib/server/integrations/garmin-csv/parse';
import { encryptJson } from '../../../lib/server/crypto';
import { ProviderAuthError } from '../../../lib/server/integrations/sdk';
import {
	createIntegration,
	deleteIntegration,
	getIntegration,
	listIntegrations,
	LOCAL_PROVIDER_ID,
	recordSyncRun,
	saveCredentials,
	setSyncState
} from '../../../lib/server/repos/integrations';
import { syncIntegration } from '../../../lib/server/sync/runner';
import { importEntries } from '../../../lib/server/repos/metrics';
import type { Actions, PageServerLoad } from './$types';

const MAX_BYTES = 5 * 1024 * 1024;

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = { userId: locals.user!.id };
	const rows = await listIntegrations(ctx);
	return {
		// OAuth providers are offered only when the server has their client id/secret.
		available: listModules()
			.filter(
				(m) =>
					m.manifest.id !== LOCAL_PROVIDER_ID &&
					(m.manifest.auth.type !== 'oauth2' || m.manifest.oauth?.configured())
			)
			.map(toPublicManifest),
		oauthResult: url.searchParams.get('oauth'),
		accounts: rows.map((r) => ({
			id: r.id,
			providerId: r.providerId,
			label: r.label,
			lastSyncAt: r.lastSyncAt,
			lastError: r.lastError,
			nextSyncAt: r.nextSyncAt,
			scheduled: r.syncIntervalMin > 0,
			module: getModule(r.providerId) ? toPublicManifest(getModule(r.providerId)!) : null
		}))
	};
};

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const ctx = { userId: locals.user!.id };
		const form = Object.fromEntries(await request.formData());
		const parsed = z
			.object({
				providerId: z.string().min(1),
				label: z.string().trim().min(1).max(255),
				token: z.string().trim().max(500).optional()
			})
			.safeParse(form);
		const mod = parsed.success ? getModule(parsed.data.providerId) : undefined;
		if (
			!parsed.success ||
			!mod ||
			mod.manifest.id === LOCAL_PROVIDER_ID ||
			mod.manifest.auth.type === 'oauth2'
		)
			return fail(400, { addInvalid: true });

		if (mod.manifest.auth.type === 'none') {
			await createIntegration(ctx, {
				providerId: mod.manifest.id,
				label: parsed.data.label,
				authType: 'none'
			});
			return;
		}

		const token = parsed.data.token;
		if (!token) return fail(400, { tokenInvalid: true });
		try {
			await mod
				.createProvider({ config: {}, credentials: { token }, timezone: locals.user!.timezone })
				.verify?.();
		} catch (e) {
			if (e instanceof ProviderAuthError) return fail(400, { tokenInvalid: true });
			throw e;
		}
		const id = await createIntegration(ctx, {
			providerId: mod.manifest.id,
			label: parsed.data.label,
			authType: mod.manifest.auth.type,
			credentialsEnc: encryptJson({ token }),
			syncIntervalMin: mod.manifest.syncIntervalMin ?? 15
		});
		// First import can take a while; don't hold the request. The scheduler retries if this dies.
		void syncIntegration(ctx, id).catch(() => undefined);
		return { started: id };
	},

	token: async ({ request, locals }) => {
		const ctx = { userId: locals.user!.id };
		const form = await request.formData();
		const integration = await getIntegration(ctx, String(form.get('id')));
		const mod = integration && getModule(integration.providerId);
		const token = String(form.get('token') ?? '').trim();
		if (!integration || !mod || !token)
			return fail(400, { tokenInvalid: true, tokenFor: String(form.get('id')) });
		try {
			await mod
				.createProvider({
					config: integration.config,
					credentials: { token },
					timezone: locals.user!.timezone
				})
				.verify?.();
		} catch (e) {
			if (e instanceof ProviderAuthError)
				return fail(400, { tokenInvalid: true, tokenFor: integration.id });
			throw e;
		}
		await saveCredentials(ctx, integration.id, encryptJson({ token }));
		await setSyncState(ctx, integration.id, { nextSyncAt: new Date() });
		void syncIntegration(ctx, integration.id).catch(() => undefined);
	},

	sync: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id'));
		const outcome = await syncIntegration({ userId: locals.user!.id }, id);
		return { syncFor: id, outcome };
	},

	remove: async ({ request, locals }) => {
		await deleteIntegration(
			{ userId: locals.user!.id },
			String((await request.formData()).get('id'))
		);
	},

	upload: async ({ request, locals }) => {
		const ctx = { userId: locals.user!.id };
		const form = await request.formData();
		const integration = await getIntegration(ctx, String(form.get('id')));
		const mod = integration && getModule(integration.providerId);
		const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
		if (!integration || !mod) return fail(404, { uploadInvalid: true });
		if (files.length === 0) return fail(400, { uploadInvalid: true, noFiles: true });

		const parse = mod.createProvider({
			config: integration.config,
			credentials: null,
			timezone: locals.user!.timezone
		}).metrics?.parseUpload;
		if (!parse) return fail(400, { uploadInvalid: true });

		const results: UploadResult[] = [];
		for (const file of files) {
			const startedAt = new Date();
			if (file.size > MAX_BYTES) {
				results.push({ name: file.name, error: 'too_large' });
				continue;
			}
			try {
				const preview = parse(
					{ name: file.name, text: await file.text() },
					{ timezone: locals.user!.timezone }
				);
				const stats = await importEntries(ctx, integration.id, preview.entries, (key) => ({
					metric: catalogLabel(key),
					group: messages.group_bp()
				}));
				await recordSyncRun(ctx, integration.id, {
					startedAt,
					ok: true,
					stats: { ...stats, skipped: preview.skippedRows }
				});
				results.push({
					name: file.name,
					...stats,
					skipped: preview.skippedRows,
					warnings: preview.warnings
				});
			} catch (e) {
				const code = e instanceof UnrecognizedFormatError ? 'unrecognized' : 'failed';
				// Never put file contents (health values) in the error text.
				await recordSyncRun(ctx, integration.id, { startedAt, ok: false, error: code });
				results.push({ name: file.name, error: code });
			}
		}
		return { integrationId: integration.id, results };
	}
};

export interface UploadResult {
	name: string;
	inserted?: number;
	updated?: number;
	unchanged?: number;
	skipped?: number;
	warnings?: string[];
	error?: 'too_large' | 'unrecognized' | 'failed';
}
