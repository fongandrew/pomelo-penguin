/**
 * Shared stubs for the netplay unit tests. Not a test file — vitest's glob is
 * `tests/**\/*.test.js`.
 */

import { RoomCore } from '../../packages/netplay/src/core.js';
import { decode, encodeJson, KIND, PROTO_VERSION } from '../../packages/netplay/src/protocol.js';

/** @typedef {import('../../packages/netplay/src/core.js').Conn} Conn */
/** @typedef {import('../../packages/netplay/src/core.js').Action} Action */
/** @typedef {import('../../packages/netplay/src/protocol.js').Envelope} Envelope */

const T0 = 1_700_000_000_000;

/**
 * A clock the tests drive by hand, so grace windows and rate limits are
 * exercised without waiting on real time.
 *
 * @param {number} [start]
 */
export function fakeClock(start = T0) {
	let t = start;
	return {
		now: () => t,
		/** @param {number} ms */
		advance(ms) {
			t += ms;
		},
	};
}

/**
 * @param {object} [opts]
 * @param {() => number} [opts.now]
 * @param {string} [opts.buildId]
 * @param {import('../../packages/netplay/src/core.js').Mode} [opts.mode]
 * @returns {RoomCore}
 */
export function makeRoom(opts = {}) {
	const now = opts.now ?? (() => T0);
	const room = new RoomCore({ now });
	room.create({
		gameId: 'test-game',
		buildId: opts.buildId ?? 'build-1',
		mode: opts.mode ?? 'realtime',
		seed: 12345,
		epoch: now(),
	});
	return room;
}

/**
 * A fresh connection handle in its pre-`hello` state.
 *
 * @param {number} [now]
 * @returns {Conn}
 */
export function makeConn(now = T0) {
	return { slot: -1, token: '', windowStart: now, windowCount: 0 };
}

/**
 * Drive a full join.
 *
 * @param {RoomCore} room
 * @param {Conn} conn
 * @param {object} [opts]
 * @param {string} [opts.name]
 * @param {string} [opts.token]
 * @param {string} [opts.buildId]
 * @param {string} [opts.gameId]
 * @param {number} [opts.protoVersion]
 * @returns {Action[]}
 */
export function join(room, conn, opts = {}) {
	return room.handle(
		conn,
		encodeJson(
			{ kind: KIND.HELLO },
			{
				gameId: opts.gameId ?? 'test-game',
				buildId: opts.buildId ?? 'build-1',
				protoVersion: opts.protoVersion ?? PROTO_VERSION,
				name: opts.name ?? 'Kid',
				...(opts.token === undefined ? {} : { token: opts.token }),
			},
		),
	);
}

/**
 * Every action decoded, in order, paired with its target.
 *
 * @param {Action[]} actions
 * @returns {Array<{ to: number, latest: boolean, env: Envelope }>}
 */
export function decoded(actions) {
	/** @type {Array<{ to: number, latest: boolean, env: Envelope }>} */
	const out = [];
	for (const action of actions) {
		const env = decode(action.bytes);
		if (env) out.push({ to: action.to, latest: action.latest, env });
	}
	return out;
}

/**
 * The first action of a given kind, decoded.
 *
 * @param {Action[]} actions
 * @param {number} kind
 * @returns {Envelope | undefined}
 */
export function firstOfKind(actions, kind) {
	return decoded(actions).find((d) => d.env.kind === kind)?.env;
}

/**
 * Every action of a given kind, decoded.
 *
 * @param {Action[]} actions
 * @param {number} kind
 * @returns {Envelope[]}
 */
export function allOfKind(actions, kind) {
	return decoded(actions)
		.filter((d) => d.env.kind === kind)
		.map((d) => d.env);
}

/**
 * A tiny opaque game payload, so tests can prove the server round-trips bytes
 * it doesn't understand.
 *
 * @param {number[]} values
 * @returns {Uint8Array}
 */
export function payload(values) {
	return Uint8Array.from(values);
}

/**
 * The first action of a given kind, or a hard failure. Keeps the tests free of
 * optional chaining on things whose absence is itself the bug.
 *
 * @param {Action[]} actions
 * @param {number} kind
 * @returns {Envelope}
 */
export function requireKind(actions, kind) {
	const env = firstOfKind(actions, kind);
	if (!env) {
		const seen = decoded(actions).map((d) => d.env.kind);
		throw new Error(`expected a message of kind ${kind}, got kinds [${seen.join(', ')}]`);
	}
	return env;
}
