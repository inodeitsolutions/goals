import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { self as worker } from '$app/service-worker';

/**
 * Offline support, deliberately small:
 *  - the app shell (build output + static files) is precached and served cache-first;
 *  - the DASHBOARD (page and its data) is network-first and the last good copy is kept, so the
 *    last known state still opens without a connection;
 *  - nothing else is cached, and mutations never go through the cache.
 * Signing out deletes the stored dashboard (it contains personal and health data).
 */

const sw = worker;

const SHELL = `shell-${version}`;
const PAGES = 'pages-v1'; // not versioned: survives deploys so the snapshot is still there
const shellPaths = [...immutable, ...assets].map((a) =>
	a.path.startsWith('/') ? a.path : `/${a.path}`
);
const shellSet = new Set(shellPaths);

// The dashboard route: the document and SvelteKit's data endpoint for it.
const isDashboard = (u: URL) => u.pathname === '/' || u.pathname === '/__data.json';
const pageKey = (u: URL) => new URL(u.pathname, u.origin).href; // ignore invalidation query strings

const OFFLINE_HTML = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline</title><body style="font-family:system-ui;margin:3rem 1rem;max-width:30rem">
<h1>Offline</h1><p>Nema veze i nema sačuvane stranice. / No connection and no saved copy of this page.</p>
<p><a href="/">Goals</a></p></body>`;

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(SHELL)
			.then((c) => c.addAll(shellPaths))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(
					keys.filter((k) => k.startsWith('shell-') && k !== SHELL).map((k) => caches.delete(k))
				)
			)
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (url.origin !== sw.location.origin) return;

	// Signing out wipes the stored dashboard before the request even reaches the server.
	if (request.method === 'POST' && url.pathname === '/logout') {
		event.waitUntil(caches.delete(PAGES));
		return;
	}
	if (request.method !== 'GET') return;

	if (shellSet.has(url.pathname)) {
		event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
		return;
	}

	if (isDashboard(url)) {
		event.respondWith(dashboard(request, url));
		return;
	}

	// Other pages: plain network, with a tiny fallback so offline is not a browser error page.
	if (request.mode === 'navigate') {
		event.respondWith(
			fetch(request).catch(
				() =>
					new Response(OFFLINE_HTML, {
						status: 503,
						headers: { 'Content-Type': 'text/html; charset=utf-8' }
					})
			)
		);
	}
});

async function dashboard(request: Request, url: URL): Promise<Response> {
	const cache = await caches.open(PAGES);
	const key = pageKey(url);
	try {
		const res = await fetch(request);
		// Only a real dashboard: a redirect means "not signed in" and must never be stored.
		if (res.ok && !res.redirected && new URL(res.url).pathname === url.pathname) {
			await cache.put(key, res.clone());
		}
		return res;
	} catch {
		const hit = await cache.match(key);
		if (hit) return hit;
		return new Response(OFFLINE_HTML, {
			status: 503,
			headers: { 'Content-Type': 'text/html; charset=utf-8' }
		});
	}
}
