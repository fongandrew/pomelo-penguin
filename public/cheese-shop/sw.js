/// <reference lib="webworker" />

const VERSION = 'd96ebf2adf';
const CACHE = `cheese-shop-${VERSION}`;

const PRECACHE = [
	'./',
	'./apple-touch-icon.png',
	'./favicon-96x96.png',
	'./favicon.ico',
	'./favicon.svg',
	'./fonts/LDI1apSQOAYtSuYWp8ZhfYe8UMLLq7s.woff2',
	'./fonts/LDI1apSQOAYtSuYWp8ZhfYe8UcLLq7s.woff2',
	'./fonts/LDI1apSQOAYtSuYWp8ZhfYe8XsLL.woff2',
	'./fonts/X7n64b87HvSqjb_WIi2yDCRwoQ_k7367_DWg89XyHw.woff2',
	'./fonts/X7n64b87HvSqjb_WIi2yDCRwoQ_k7367_DWs89XyHw.woff2',
	'./fonts/X7n64b87HvSqjb_WIi2yDCRwoQ_k7367_DWu89U.woff2',
	'./fonts/fonts.css',
	'./icon-192.png',
	'./icon-512.png',
	'./index.html',
	'./site.webmanifest',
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
