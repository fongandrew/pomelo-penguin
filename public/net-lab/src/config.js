/**
 * Where the relay lives, and which game we claim to be.
 *
 * The server origin is overridable via `?server=` so the same build can be
 * pointed at the Node adapter, a local `wrangler dev`, or production without a
 * rebuild — which is what makes the Playwright suite able to drive real
 * sockets. A game would normally just hardcode its production origin here.
 */

export const GAME_ID = 'net-lab';

/** Fallback when nothing else says otherwise. */
const DEFAULT_SERVER = 'http://127.0.0.1:8788';

/**
 * @returns {string}
 */
export function serverUrl() {
	const fromQuery = new URLSearchParams(location.search).get('server');
	if (fromQuery) return fromQuery;
	try {
		const saved = localStorage.getItem('net-lab:server');
		if (saved) return saved;
	} catch {
		// private mode
	}
	return DEFAULT_SERVER;
}

/**
 * @param {string} url
 */
export function rememberServer(url) {
	try {
		localStorage.setItem('net-lab:server', url);
	} catch {
		// private mode; the query param still works
	}
}

/**
 * The build hash the room pins on. Served from version.json, which the deploy
 * pipeline stamps with the same sha256 the service worker uses — see
 * scripts/prepare-sw.js. Falls back to 'dev' when the file isn't there, which
 * is the local-dev case.
 *
 * @returns {Promise<string>}
 */
export async function buildId() {
	try {
		const res = await fetch('./version.json', { cache: 'no-store' });
		if (!res.ok) return 'dev';
		const json = await res.json();
		return typeof json.buildId === 'string' ? json.buildId : 'dev';
	} catch {
		return 'dev';
	}
}
