<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import Icon, { type IconName } from '../../lib/components/Icon.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	// Primary destinations stay in the mobile bottom bar; the rest live under "More".
	type NavLink = { href: string; label: string; icon: IconName };
	const primary: NavLink[] = $derived([
		{ href: '/', label: m.nav_dashboard(), icon: 'dashboard' },
		{ href: '/today', label: m.nav_today(), icon: 'today' },
		{ href: '/tasks', label: m.nav_tasks(), icon: 'tasks' },
		{ href: '/quick', label: m.nav_quick(), icon: 'quick' }
	]);
	const secondary: NavLink[] = $derived([
		{ href: '/review', label: m.nav_review(), icon: 'review' },
		{ href: '/metrics', label: m.nav_metrics(), icon: 'metrics' },
		{ href: '/archive', label: m.nav_archive(), icon: 'archive' },
		{ href: '/integrations', label: m.nav_integrations(), icon: 'integrations' },
		{ href: '/settings', label: m.nav_settings(), icon: 'settings' }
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

<header
	class="sticky top-0 z-20 border-b border-neutral-200/80 bg-white/80 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/80"
>
	<div class="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
		<a href="/" class="flex items-center gap-2 text-lg font-semibold tracking-tight">
			<img src="/icon.svg" alt="" class="size-7 rounded-lg" />
			{m.app_name()}
		</a>
		<nav class="hidden items-center gap-0.5 md:flex">
			{#each all as l (l.href)}
				<a
					href={l.href}
					aria-current={active(l.href) ? 'page' : undefined}
					class="rounded-lg px-2.5 py-1.5 text-sm transition-colors {active(l.href)
						? 'bg-blue-50 font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
						: 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'}"
					>{l.label}</a
				>
			{/each}
		</nav>
		<form method="POST" action="/logout">
			<button
				class="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
				title={data.user.email}
			>
				<Icon name="logout" class="size-4" />
				<span class="hidden sm:inline">{m.nav_logout()}</span>
				<span class="sr-only sm:hidden">{m.nav_logout()}</span>
			</button>
		</form>
	</div>
</header>

<div class="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-5xl flex-col px-4 pt-5 pb-24 md:pb-10">
	{#if offline}
		<div
			class="mb-3 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200"
			role="status"
		>
			{m.offline_banner()}
		</div>
	{/if}

	<main class="flex-1">{@render children()}</main>
</div>

<nav
	class="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-neutral-200/80 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden dark:border-neutral-800 dark:bg-neutral-950/90"
>
	{#each primary as l (l.href)}
		<a
			href={l.href}
			aria-current={active(l.href) ? 'page' : undefined}
			class="flex flex-col items-center gap-0.5 px-1 py-2 text-[11px] leading-tight {active(l.href)
				? 'font-medium text-blue-600 dark:text-blue-400'
				: 'text-neutral-500 dark:text-neutral-400'}"
		>
			<Icon name={l.icon} />
			<span class="max-w-full truncate">{l.label}</span>
		</a>
	{/each}
	<div class="relative flex">
		<button
			type="button"
			class="flex flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] leading-tight {moreOpen ||
			secondary.some((l) => active(l.href))
				? 'font-medium text-blue-600 dark:text-blue-400'
				: 'text-neutral-500 dark:text-neutral-400'}"
			aria-expanded={moreOpen}
			onclick={() => (moreOpen = !moreOpen)}
		>
			<Icon name="more" />
			<span>{m.nav_more()}</span>
		</button>
		{#if moreOpen}
			<div
				class="absolute right-2 bottom-full mb-2 flex w-52 flex-col rounded-2xl border border-neutral-200 bg-white p-1.5 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
			>
				{#each secondary as l (l.href)}
					<a
						href={l.href}
						class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm {active(l.href)
							? 'bg-blue-50 font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
							: 'hover:bg-neutral-100 dark:hover:bg-neutral-800'}"
					>
						<Icon name={l.icon} class="size-4.5" />
						{l.label}
					</a>
				{/each}
			</div>
		{/if}
	</div>
</nav>
