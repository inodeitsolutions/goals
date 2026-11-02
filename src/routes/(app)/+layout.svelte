<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	// Primary destinations stay in the mobile bottom bar; the rest live under "More".
	const primary = $derived([
		{ href: '/', label: m.nav_dashboard() },
		{ href: '/tasks', label: m.nav_tasks() },
		{ href: '/quick', label: m.nav_quick() },
		{ href: '/review', label: m.nav_review() }
	]);
	const secondary = $derived([
		{ href: '/metrics', label: m.nav_metrics() },
		{ href: '/archive', label: m.nav_archive() },
		{ href: '/integrations', label: m.nav_integrations() },
		{ href: '/settings', label: m.nav_settings() }
	]);
	const all = $derived([...primary, ...secondary]);

	const active = (href: string) =>
		href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);

	let offline = $state(false);
	$effect(() => {
		offline = !navigator.onLine;
		const on = () => (offline = false);
		const off = () => (offline = true);
		window.addEventListener('online', on);
		window.addEventListener('offline', off);
		return () => {
			window.removeEventListener('online', on);
			window.removeEventListener('offline', off);
		};
	});

	let moreOpen = $state(false);
	$effect(() => {
		void page.url.pathname;
		moreOpen = false;
	});
</script>

<div class="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 pb-20 sm:pb-8">
	<header class="flex items-center justify-between gap-2 py-4">
		<a href="/" class="text-lg font-semibold">{m.app_name()}</a>
		<nav class="hidden flex-wrap justify-center gap-1 sm:flex">
			{#each all as l (l.href)}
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

	{#if offline}
		<div
			class="mb-3 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200"
			role="status"
		>
			{m.offline_banner()}
		</div>
	{/if}

	<main class="flex-1">{@render children()}</main>

	<nav
		class="fixed inset-x-0 bottom-0 flex justify-around border-t border-neutral-200 bg-white py-2 sm:hidden dark:border-neutral-800 dark:bg-neutral-900"
	>
		{#each primary as l (l.href)}
			<a
				href={l.href}
				class="px-2 py-1 text-xs {active(l.href) ? 'font-semibold' : 'text-neutral-500'}"
				>{l.label}</a
			>
		{/each}
		<div class="relative">
			<button
				type="button"
				class="px-2 py-1 text-xs {secondary.some((l) => active(l.href))
					? 'font-semibold'
					: 'text-neutral-500'}"
				aria-expanded={moreOpen}
				onclick={() => (moreOpen = !moreOpen)}>{m.nav_more()}</button
			>
			{#if moreOpen}
				<div
					class="absolute right-0 bottom-9 flex w-44 flex-col rounded-xl border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-800 dark:bg-neutral-900"
				>
					{#each secondary as l (l.href)}
						<a
							href={l.href}
							class="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
							>{l.label}</a
						>
					{/each}
				</div>
			{/if}
		</div>
	</nav>
</div>
