<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<main class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-4">
	<h1 class="text-2xl font-semibold">{m.register_title()}</h1>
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
				autocomplete="new-password"
				minlength="10"
				required
			/>
		</div>
		{#if form?.exists}<p class="text-sm text-red-600">{m.register_error_exists()}</p>{/if}
		{#if form?.weakPassword}<p class="text-sm text-red-600">{m.register_error_password()}</p>{/if}
		{#if form?.limited}<p class="text-sm text-red-600">{m.register_rate_limited()}</p>{/if}
		{#if form?.disabled}<p class="text-sm text-red-600">{m.register_disabled()}</p>{/if}
		<button class="btn" type="submit">{m.register_submit()}</button>
	</form>
	<p class="muted">{m.have_account()} <a class="underline" href="/login">{m.login_title()}</a></p>
</main>
