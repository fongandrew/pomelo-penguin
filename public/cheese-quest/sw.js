/// <reference lib="webworker" />

const VERSION = '131f9669eb';
const CACHE = `cheese-quest-${VERSION}`;

const PRECACHE = [
	'./',
	'./apple-touch-icon.png',
	'./assets/lobster-1.png',
	'./assets/lobster-2.png',
	'./assets/lobster-animated.png',
	'./favicon-96x96.png',
	'./favicon.ico',
	'./favicon.svg',
	'./icon-192.png',
	'./icon-512.png',
	'./index.html',
	'./levels/debug-gallery.txt',
	'./levels/dialogue.txt',
	'./levels/level1.txt',
	'./levels/level2.txt',
	'./levels/level3.txt',
	'./site.webmanifest',
	'./src/assets.js',
	'./src/combat.js',
	'./src/dialogue.js',
	'./src/enemies.js',
	'./src/input.js',
	'./src/level.js',
	'./src/loop.js',
	'./src/main.js',
	'./src/minimap.js',
	'./src/movement.js',
	'./src/profile-ui.js',
	'./src/projectiles.js',
	'./src/render.js',
	'./src/save.js',
	'./src/settings.js',
	'./src/ui.js',
	'./src/world.js',
	'./styles.css',
	'./web-app-manifest-192x192.png',
	'./web-app-manifest-512x512.png',
];

self.addEventListener('install', (event) => {
	// `cache: 'reload'` bypasses the browser HTTP cache during install so the
	// SW always precaches fresh bytes — defends against stale assets sneaking
	// in via long-lived HTTP cache headers.
	const requests = PRECACHE.map((url) => new Request(url, { cache: 'reload' }));
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
	self.skipWaiting();
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
			)
			.then(() => self.clients.claim()),
	);
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	event.respondWith(
		caches.match(request).then((cached) => {
			if (cached) return cached;
			return fetch(request)
				.then((response) => {
					if (response && (response.ok || response.type === 'opaque')) {
						const copy = response.clone();
						caches.open(CACHE).then((cache) => cache.put(request, copy));
					}
					return response;
				})
				.catch(() => {
					if (request.mode === 'navigate') return caches.match('./index.html');
					return Response.error();
				});
		}),
	);
});
