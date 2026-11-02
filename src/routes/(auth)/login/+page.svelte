<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<main class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-4">
	<h1 class="text-2xl font-semibold">{m.login_title()}</h1>
	<form method="POST" class="card flex flex-col gap-3">
		<div>
			<label class="label" for="email">{m.email()}</label>
			<input
				class="input"
				id="email"
				name="email"
				type="email"
				autocomplete="email"
				required
				value={form?.email ?? ''}
			/>
		</div>
		<div>
			<label class="label" for="password">{m.password()}</label>
			<input
				class="input"
				id="password"
				name="password"
				type="password"
				autocomplete="current-password"
				required
			/>
		</div>
		{#if form?.limited}<p class="text-sm text-red-600">
				{m.login_rate_limited({ minutes: form.limited })}
			</p>{/if}
		{#if form?.error}<p class="text-sm text-red-600">{m.login_error()}</p>{/if}
		<button class="btn" type="submit">{m.login_submit()}</button>
	</form>
	{#if data.registrationEnabled}
		<p class="muted">
			{m.no_account()} <a class="underline" href="/register">{m.register_title()}</a>
		</p>
	{/if}
</main>
