<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import * as messages from '#lib/paraglide/messages.js';
	import { fmtDateTime } from '../../../lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errorText = (code: string) =>
		code === 'too_large'
			? m.import_too_large()
			: code === 'unrecognized'
				? m.import_unrecognized()
				: '!';

	const errorLine = (e: string) =>
		e === 'auth' ? m.integration_err_auth() : e === 'rate_limited' ? m.integration_err_rate() : e;

	// Start on the first provider so the select is never blank.
	// svelte-ignore state_referenced_locally
	let selected = $state(data.available[0]?.id ?? '');
	const selectedManifest = $derived(
		data.available.find((p) => p.id === selected) ?? data.available[0]
	);

	// Where to find the token, per provider (`integration_token_help_<id>`), else a generic line.
	const lookup = messages as unknown as Record<string, (() => string) | undefined>;
	const tokenHelp = (id: string | undefined) =>
		lookup[`integration_token_help_${(id ?? '').replaceAll('-', '_')}`]?.() ??
		m.integration_token_help();

	function warningText(w: string): string {
		const [code, arg] = w.split(':');
		return code === 'bp_weekly_range' ? m.warn_bp_weekly_range({ n: Number(arg) }) : w;
	}
</script>

<h1 class="page-title mb-4">{m.integrations_title()}</h1>
{#if data.oauthResult === 'connected'}
	<p class="mb-4 text-emerald-700 dark:text-emerald-400">{m.integration_oauth_connected()}</p>
{:else if data.oauthResult === 'failed'}
	<p class="error-text mb-4">{m.integration_oauth_failed()}</p>
{/if}

<div class="mb-6 grid gap-4">
	{#each data.accounts as a (a.id)}
		<section class="card flex flex-col gap-3">
			<div class="flex flex-wrap items-start justify-between gap-2">
				<div>
					<h2 class="font-semibold">{a.label}</h2>
					<div class="muted">{a.module?.name ?? a.providerId}</div>
				</div>
				{#if a.providerId === 'local'}
					<span class="badge badge-idle">{m.integrations_builtin()}</span>
				{:else}
					<form
						method="POST"
						action="?/remove"
						use:enhance={({ cancel }) => {
							if (!confirm(m.integration_remove_confirm())) cancel();
						}}
					>
						<input type="hidden" name="id" value={a.id} />
						<button class="btn-danger">{m.integration_remove()}</button>
					</form>
				{/if}
			</div>

			{#if a.providerId === 'local'}
				<p class="muted">{m.integration_local_desc()}</p>
			{:else}
				<p class="muted">
					{a.lastSyncAt
						? m.integration_last_import({ date: fmtDateTime(a.lastSyncAt, data.user.timezone) })
						: m.integration_never()}
				</p>
				{#if a.lastError}
					<p class="error-text">{errorLine(a.lastError)}</p>
				{:else if a.scheduled && a.nextSyncAt}
					<p class="muted">
						{m.integration_next_sync({ date: fmtDateTime(a.nextSyncAt, data.user.timezone) })}
					</p>
				{/if}
			{/if}

			{#if a.module?.canUpload}
				<p class="muted">{m.upload_hint()}</p>
				<form
					method="POST"
					action="?/upload"
					enctype="multipart/form-data"
					use:enhance
					class="flex flex-wrap items-center gap-2"
				>
					<input type="hidden" name="id" value={a.id} />
					<input
						class="input max-w-sm"
						type="file"
						name="files"
						accept=".csv,text/csv"
						multiple
						required
					/>
					<button class="btn">{m.upload_run()}</button>
				</form>

				{#if form && 'results' in form && form.integrationId === a.id}
					<ul class="flex flex-col gap-2 text-sm">
						{#each form.results as r (r.name)}
							<li>
								<span class="font-medium">{r.name}</span>:
								{#if r.error}
									<span class="text-red-600">{errorText(r.error)}</span>
								{:else}
									{m.import_result({
										inserted: r.inserted ?? 0,
										updated: r.updated ?? 0,
										unchanged: r.unchanged ?? 0
									})}
									{#if r.skipped}<span class="muted"
											>({m.import_skipped_rows({ n: r.skipped })})</span
										>{/if}
									{#each r.warnings ?? [] as w (w)}<p class="muted">{warningText(w)}</p>{/each}
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
				{#if form && 'noFiles' in form}<p class="error-text">
						{m.import_no_files()}
					</p>{/if}
			{/if}
			{#if a.scheduled}
				<div class="flex flex-wrap items-center gap-2">
					<form method="POST" action="?/sync" use:enhance>
						<input type="hidden" name="id" value={a.id} />
						<button class="btn-ghost">{m.integration_sync_now()}</button>
					</form>
					{#if form && 'syncFor' in form && form.syncFor === a.id}
						<span class="muted">
							{form.outcome === 'ok'
								? m.integration_sync_ok()
								: form.outcome === 'busy'
									? m.integration_sync_busy()
									: m.integration_sync_failed()}
						</span>
					{/if}
				</div>
				{#if a.module?.authType === 'oauth2'}
					<a
						class="btn-ghost self-start"
						href={`/integrations/oauth/${encodeURIComponent(a.providerId)}/start?id=${a.id}`}
						>{m.integration_oauth_reconnect()}</a
					>
				{:else}
					<form
						method="POST"
						action="?/token"
						use:enhance
						class="flex flex-wrap items-center gap-2"
					>
						<input type="hidden" name="id" value={a.id} />
						<input
							class="input max-w-xs"
							type="password"
							name="token"
							autocomplete="off"
							placeholder={m.integration_token()}
							required
						/>
						<button class="btn-ghost">{m.integration_token_replace()}</button>
						{#if form && 'tokenFor' in form && form.tokenFor === a.id}
							<span class="error-text">{m.integration_token_invalid()}</span>
						{/if}
					</form>
				{/if}
			{/if}
		</section>
	{/each}
</div>

{#snippet providerFields()}
	<div>
		<label class="label" for="providerId">{m.integration_provider()}</label>
		<select class="input" id="providerId" name="providerId" bind:value={selected}>
			{#each data.available as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
		</select>
	</div>
	<div class="sm:col-span-2">
		<label class="label" for="ilabel">{m.integration_label()}</label>
		<input class="input" id="ilabel" name="label" required value={selectedManifest?.name ?? ''} />
	</div>
{/snippet}

{#if selectedManifest?.authType === 'oauth2'}
	<!-- OAuth: a plain GET to the start route, which redirects to the provider's consent page. -->
	<form
		method="GET"
		action={`/integrations/oauth/${encodeURIComponent(selectedManifest.id)}/start`}
		class="card grid max-w-xl gap-3 sm:grid-cols-3"
	>
		{@render providerFields()}
		<p class="muted sm:col-span-3">{tokenHelp(selectedManifest.id)}</p>
		<div class="sm:col-span-3"><button class="btn">{m.integration_oauth_connect()}</button></div>
	</form>
{:else if data.available.length}
	<form method="POST" action="?/add" use:enhance class="card grid max-w-xl gap-3 sm:grid-cols-3">
		{@render providerFields()}
		{#if selectedManifest?.authType === 'api_token'}
			<div class="sm:col-span-3">
				<label class="label" for="token">{m.integration_token()}</label>
				<input class="input" id="token" name="token" type="password" autocomplete="off" required />
				<p class="muted mt-1">{tokenHelp(selectedManifest?.id)}</p>
			</div>
		{/if}
		{#if form && 'tokenInvalid' in form && !('tokenFor' in form)}
			<p class="error-text sm:col-span-3">{m.integration_token_invalid()}</p>
		{/if}
		{#if form && 'started' in form}<p class="muted sm:col-span-3">
				{m.integration_first_sync()}
			</p>{/if}
		<div class="sm:col-span-3"><button class="btn">{m.integration_add()}</button></div>
	</form>
{/if}
