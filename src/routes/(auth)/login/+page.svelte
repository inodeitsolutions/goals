<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<main class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-4">
	<div class="flex flex-col items-center gap-3 text-center">
		<img src="/icon.svg" alt="" class="size-14 rounded-2xl shadow-sm" />
		<h1 class="page-title">{m.login_title()}</h1>
	</div>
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
		{#if form?.limited}<p class="error-text">
				{m.login_rate_limited({ minutes: form.limited })}
			</p>{/if}
		{#if form?.error}<p class="error-text">{m.login_error()}</p>{/if}
		<button class="btn" type="submit">{m.login_submit()}</button>
	</form>
	{#if data.registrationEnabled}
		<p class="muted text-center">
			{m.no_account()} <a class="underline" href="/register">{m.register_title()}</a>
		</p>
	{/if}
</main>
