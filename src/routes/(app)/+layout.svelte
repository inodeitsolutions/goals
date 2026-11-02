<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const links = $derived([
		{ href: '/', label: m.nav_dashboard() },
		{ href: '/tasks', label: m.nav_tasks() },
		{ href: '/metrics', label: m.nav_metrics() },
		{ href: '/quick', label: m.nav_quick() },
		{ href: '/archive', label: m.nav_archive() },
		{ href: '/integrations', label: m.nav_integrations() },
		{ href: '/settings', label: m.nav_settings() }
	]);

	const active = (href: string) =>
		href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);
</script>

<div class="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 pb-20 sm:pb-8">
	<header class="flex items-center justify-between py-4">
		<a href="/" class="text-lg font-semibold">{m.app_name()}</a>
		<nav class="hidden gap-1 sm:flex">
			{#each links as l (l.href)}
				<a
					href={l.href}
					class="rounded-lg px-3 py-1.5 text-sm hover:bg-neutral-200 dark:hover:bg-neutral-800 {active(
						l.href
					)
						? 'bg-neutral-200 font-medium dark:bg-neutral-800'
						: ''}">{l.label}</a
				>
			{/each}
		</nav>
		<form method="POST" action="/logout">
			<button class="muted hover:underline" title={data.user.email}>{m.nav_logout()}</button>
		</form>
	</header>

	<main class="flex-1">{@render children()}</main>

	<nav
		class="fixed inset-x-0 bottom-0 flex justify-around border-t border-neutral-200 bg-white py-2 sm:hidden dark:border-neutral-800 dark:bg-neutral-900"
	>
		{#each links as l (l.href)}
			<a
				href={l.href}
				class="px-2 py-1 text-xs {active(l.href) ? 'font-semibold' : 'text-neutral-500'}"
				>{l.label}</a
			>
		{/each}
	</nav>
</div>
