<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDateTime } from '../../../lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errorText = (code: string) =>
		code === 'too_large'
			? m.import_too_large()
			: code === 'unrecognized'
				? m.import_unrecognized()
				: '!';

	function warningText(w: string): string {
		const [code, arg] = w.split(':');
		return code === 'bp_weekly_range' ? m.warn_bp_weekly_range({ n: Number(arg) }) : w;
	}
</script>

<h1 class="mb-4 text-2xl font-semibold">{m.integrations_title()}</h1>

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
				{#if a.lastError}<p class="text-sm text-red-600">
						{m.integration_last_error({ error: a.lastError })}
					</p>{/if}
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
				{#if form && 'noFiles' in form}<p class="text-sm text-red-600">
						{m.import_no_files()}
					</p>{/if}
			{/if}
		</section>
	{/each}
</div>

{#if data.available.length}
	<form method="POST" action="?/add" use:enhance class="card grid max-w-xl gap-3 sm:grid-cols-3">
		<div>
			<label class="label" for="providerId">{m.integration_provider()}</label>
			<select class="input" id="providerId" name="providerId">
				{#each data.available as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
			</select>
		</div>
		<div class="sm:col-span-2">
			<label class="label" for="ilabel">{m.integration_label()}</label>
			<input class="input" id="ilabel" name="label" required value="Garmin" />
		</div>
		<div class="sm:col-span-3"><button class="btn">{m.integration_add()}</button></div>
	</form>
{/if}
