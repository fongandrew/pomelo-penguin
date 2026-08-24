/**
 * The harness "game". Three mechanics, one per state category:
 *
 * - owned: your dot, which only you write and everyone else interpolates
 * - seed-derived: the hazard ring, computed from seed + tick, never transmitted
 * - contested: the coins, where two players tapping at once must resolve to one
 *   winner in the same order on every client
 */

import { Reader, Writer } from './net/pack.js';
import { streamFor } from './net/rng.js';
import { COIN_COUNT, WORLD } from './state.js';

/** How often owned state goes out. 20Hz — see the cost model in the plan. */
export const SNAPSHOT_HZ = 20;

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Coin} Coin */
/** @typedef {import('./state.js').Dot} Dot */

/**
 * Coin positions come from the room seed, so every client lays out the same
 * board without a byte crossing the wire.
 *
 * @param {number} seed
 * @returns {Coin[]}
 */
export function makeCoins(seed) {
	/** @type {Coin[]} */
	const coins = [];
	for (let i = 0; i < COIN_COUNT; i++) {
		const r = streamFor(seed, 1000 + i);
		coins.push({
			id: i,
			x: 80 + r() * (WORLD - 160),
			y: 80 + r() * (WORLD - 160),
			takenBy: -1,
			pending: false,
		});
	}
	return coins;
}

/**
 * The hazard ring: pure seed + time, identical on every client, zero bandwidth.
 * If two screens ever disagree about where these are, determinism is broken —
 * which is precisely what this harness is for.
 *
 * @param {number} seed
 * @param {number} serverTick
 * @returns {Array<{ x: number, y: number, r: number }>}
 */
export function hazards(seed, serverTick) {
	const out = [];
	const count = 5;
	for (let i = 0; i < count; i++) {
		const r = streamFor(seed, 7000 + i);
		const radius = 120 + r() * 260;
		const speed = 0.0004 + r() * 0.0008;
		const phase = r() * Math.PI * 2;
		const angle = phase + serverTick * speed;
		out.push({
			x: WORLD / 2 + Math.cos(angle) * radius,
			y: WORLD / 2 + Math.sin(angle) * radius,
			r: 16 + r() * 10,
		});
	}
	return out;
}

/**
 * Owned state on the wire: two quantized coordinates and a hue. Six bytes at
 * 20Hz is 120 B/s per player — the kind of number that keeps a room inside the
 * free tier.
 *
 * @param {Dot} dot
 * @returns {Uint8Array}
 */
export function encodeDot(dot) {
	return new Writer(8).q16(dot.x, 0, WORLD).q16(dot.y, 0, WORLD).u16(dot.hue).done();
}

/**
 * @param {Uint8Array} bytes
 * @returns {Dot}
 */
export function decodeDot(bytes) {
	const r = new Reader(bytes);
	return { x: r.q16(0, WORLD), y: r.q16(0, WORLD), hue: r.u16() };
}

/**
 * @param {number} coinId
 * @returns {Uint8Array}
 */
export function encodeGrab(coinId) {
	return new Writer(2).u8(coinId).done();
}

/**
 * @param {Uint8Array} bytes
 * @returns {number}
 */
export function decodeGrab(bytes) {
	return new Reader(bytes).u8();
}

/**
 * A full snapshot for the server's keyframe cache: every coin's owner. Any
 * client can produce it, and determinism means they all agree.
 *
 * @param {State} state
 * @returns {Uint8Array}
 */
export function encodeKeyframe(state) {
	const w = new Writer(COIN_COUNT + 2);
	w.u8(state.coins.length);
	for (const coin of state.coins) w.i8(coin.takenBy);
	return w.done();
}

/**
 * @param {State} state
 * @param {Uint8Array} bytes
 */
export function applyKeyframe(state, bytes) {
	const r = new Reader(bytes);
	const count = r.u8();
	for (let i = 0; i < count && i < state.coins.length; i++) {
		const coin = state.coins[i];
		if (!coin) continue;
		coin.takenBy = r.i8();
		coin.pending = false;
	}
}

/**
 * The coin under a world-space point, if any is still free.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {Coin | undefined}
 */
export function coinAt(state, x, y) {
	for (const coin of state.coins) {
		if (coin.takenBy !== -1) continue;
		if (Math.hypot(coin.x - x, coin.y - y) < 46) return coin;
	}
	return undefined;
}

/**
 * @param {State} state
 * @returns {number}
 */
export function scoreOf(state) {
	return state.coins.filter((c) => c.takenBy === state.slot).length;
}
