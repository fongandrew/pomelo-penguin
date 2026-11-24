/**
 * The stub Worker: route a join code to its Durable Object and hand off the
 * WebSocket upgrade. Everything stateful lives in the DO; this file is a
 * dispatcher plus the origin gate.
 */

import { isValidCode, normalizeCode, randomCode } from '../../packages/netplay/src/codes.js';
import { originAllowed } from '../../packages/netplay/src/origin.js';
import { randomSeed } from '../../packages/netplay/src/rng.js';

/** How many room-creation attempts before we admit the namespace is unlucky. */
const CODE_ATTEMPTS = 8;

/**
 * @param {string} gameId
 * @param {string} code
 * @returns {string}
 */
function roomName(gameId, code) {
	// Namespacing by game means code KRT4 in the racer and KRT4 in the card game
	// are different rooms, so the code space isn't shared across products.
	return `${gameId}:${code}`;
}

/**
 * @param {Record<string, string>} [extra]
 * @returns {Record<string, string>}
 */
function cors(extra = {}) {
	return {
		'access-control-allow-origin': '*',
		'access-control-allow-headers': 'content-type',
		'access-control-allow-methods': 'GET,POST,OPTIONS',
		...extra,
	};
}

/**
 * Spend one request from a client's budget. Keyed by IP because players have no
 * accounts — there is nothing better to key on — so the limits in wrangler.jsonc
 * are sized for a shared household connection.
 *
 * @param {any} limiter
 * @param {Request} request
 * @returns {Promise<boolean>}
 */
async function withinLimit(limiter, request) {
	const key = request.headers.get('cf-connecting-ip') ?? 'unknown';
	const { success } = await limiter.limit({ key });
	return success;
}

export default {
	/**
	 * @param {Request} request
	 * @param {Record<string, any>} env
	 * @returns {Promise<Response>}
	 */
	async fetch(request, env) {
		const url = new URL(request.url);
		const allowed = String(env['ALLOWED_ORIGINS'] ?? '');

		if (request.method === 'OPTIONS') {
			return new Response(null, { status: 204, headers: cors() });
		}

		if (url.pathname === '/health') {
			return Response.json({ ok: true, adapter: 'durable-object' }, { headers: cors() });
		}

		if (url.pathname === '/rooms' && request.method === 'POST') {
			if (!originAllowed(request.headers.get('origin'), allowed)) {
				return Response.json({ error: 'origin' }, { status: 403, headers: cors() });
			}
			if (!(await withinLimit(env['CREATE_LIMIT'], request))) {
				return Response.json({ error: 'rate_limited' }, { status: 429, headers: cors() });
			}
			/** @type {any} */
			let body;
			try {
				body = await request.json();
			} catch {
				return Response.json({ error: 'bad_json' }, { status: 400, headers: cors() });
			}
			const gameId = String(body?.gameId ?? '');
			const buildId = String(body?.buildId ?? '');
			if (!gameId || !buildId) {
				return Response.json({ error: 'bad_request' }, { status: 400, headers: cors() });
			}
			const mode = body?.mode === 'turnbased' ? 'turnbased' : 'realtime';
			const init = { gameId, buildId, mode, seed: randomSeed(), epoch: Date.now() };

			// Codes are always server-generated. A client that picks its own could
			// squat the code it expects a friend to create.
			for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
				const code = randomCode();
				const stub = env['ROOMS'].get(env['ROOMS'].idFromName(roomName(gameId, code)));
				const res = await stub.fetch('https://room/create', {
					method: 'POST',
					body: JSON.stringify(init),
				});
				if (res.status === 409) continue; // taken; roll again
				if (!res.ok)
					return Response.json(
						{ error: 'create_failed' },
						{ status: 500, headers: cors() },
					);
				return Response.json(
					{ code, seed: init.seed, epoch: init.epoch, mode: init.mode },
					{ headers: cors() },
				);
			}
			return Response.json({ error: 'no_code' }, { status: 503, headers: cors() });
		}

		if (url.pathname === '/ws') {
			if (!originAllowed(request.headers.get('origin'), allowed)) {
				return new Response('forbidden origin', { status: 403 });
			}
			const gameId = url.searchParams.get('game') ?? '';
			const code = normalizeCode(url.searchParams.get('room') ?? '');
			if (!gameId || !isValidCode(code)) {
				return new Response('bad room', { status: 400 });
			}
			// Before the stub: even a wrong guess at a code wakes a Durable Object.
			if (!(await withinLimit(env['JOIN_LIMIT'], request))) {
				return new Response('rate limited', { status: 429 });
			}
			const stub = env['ROOMS'].get(env['ROOMS'].idFromName(roomName(gameId, code)));
			return stub.fetch(request);
		}

		return new Response('not found', { status: 404 });
	},
};

export { GameRoom } from './room.js';
