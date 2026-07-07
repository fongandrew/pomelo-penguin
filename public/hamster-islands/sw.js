/// <reference lib="webworker" />

const VERSION = 'dev';
const CACHE = `hamster-islands-${VERSION}`;

const PRECACHE = [
	'./',
	'./apple-touch-icon.png',
	'./favicon-96x96.png',
	'./favicon.ico',
	'./favicon.svg',
	'./icon-192.png',
	'./icon-512.png',
	'./index.html',
	'./site.webmanifest',
	'./src/audio.js',
	'./src/constants.js',
	'./src/game.js',
	'./src/hazards.js',
	'./src/input.js',
	'./src/items.js',
	'./src/levels.js',
	'./src/loop.js',
	'./src/main.js',
	'./src/matter.js',
	'./src/physics.js',
	'./src/predict.js',
	'./src/render.js',
	'./src/state.js',
	'./src/ui.js',
	'./src/world.js',
	'./styles.css',
	'./vendor/matter.min.js',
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
