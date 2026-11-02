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
import {
	createIntegration,
	deleteIntegration,
	getIntegration,
	listIntegrations,
	LOCAL_PROVIDER_ID,
	recordSyncRun
} from '../../../lib/server/repos/integrations';
import { importEntries } from '../../../lib/server/repos/metrics';
import type { Actions, PageServerLoad } from './$types';

const MAX_BYTES = 5 * 1024 * 1024;

export const load: PageServerLoad = async ({ locals }) => {
	const ctx = { userId: locals.user!.id };
	const rows = await listIntegrations(ctx);
	return {
		// Only account-less / token-less providers can be added until credential storage exists.
		available: listModules()
			.filter((m) => m.manifest.id !== LOCAL_PROVIDER_ID && m.manifest.auth.type === 'none')
			.map(toPublicManifest),
		accounts: rows.map((r) => ({
			id: r.id,
			providerId: r.providerId,
			label: r.label,
			lastSyncAt: r.lastSyncAt,
			lastError: r.lastError,
			module: getModule(r.providerId) ? toPublicManifest(getModule(r.providerId)!) : null
		}))
	};
};

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const parsed = z
			.object({ providerId: z.string().min(1), label: z.string().trim().min(1).max(255) })
			.safeParse(Object.fromEntries(await request.formData()));
		const mod = parsed.success ? getModule(parsed.data.providerId) : undefined;
		if (
			!parsed.success ||
			!mod ||
			mod.manifest.id === LOCAL_PROVIDER_ID ||
			mod.manifest.auth.type !== 'none'
		)
			return fail(400, { addInvalid: true });
		await createIntegration(
			{ userId: locals.user!.id },
			{ providerId: mod.manifest.id, label: parsed.data.label, authType: mod.manifest.auth.type }
		);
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
