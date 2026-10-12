/**
 * The golden carrot — the race's one contested object. It starts hidden in a
 * bush; a runner who searches the right bush gets it, a bonked holder drops it
 * in front of the obstacle they missed, and a runner close enough to the
 * holder can take it. Every transition is a small pure-ish verb on the state
 * so a networked version can turn each one into a single contested claim.
 */

import { GROUND_Y, REACH, STEAL_GUARD_MS, TAKE_RANGE } from './constants.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Runner} Runner */

/** @typedef {'found' | 'empty' | 'far' | 'searched'} SearchResult */

/**
 * @param {State} state
 * @param {number} id
 * @returns {Runner}
 */
function runner(state, id) {
	return /** @type {Runner} */ (state.runners[id]);
}

/**
 * Can runner `id` act (search, grab, take) right now?
 *
 * @param {Runner} r
 */
function canAct(r) {
	return r.hurtMs <= 0;
}

/**
 * Search bush `spot`. Finding the carrot hands it straight over.
 *
 * @param {State} state
 * @param {number} id Runner id.
 * @param {number} spot
 * @returns {SearchResult}
 */
export function searchSpot(state, id, spot) {
	const r = runner(state, id);
	const x = state.course.spots[spot];
	const s = state.spots[spot];
	if (x === undefined || !s || !canAct(r)) return 'far';
	if (Math.abs(r.x - x) > REACH) return 'far';
	s.rustleMs = 450;
	if (s.searched) return 'searched';
	s.searched = true;
	if (state.carrot.at === 'hidden' && state.course.carrotSpot === spot) {
		give(state, id);
		return 'found';
	}
	return 'empty';
}

/**
 * Pick a dropped carrot up off the ground.
 *
 * @param {State} state
 * @param {number} id
 * @returns {boolean}
 */
export function pickUp(state, id) {
	const r = runner(state, id);
	if (state.carrot.at !== 'ground' || !canAct(r)) return false;
	if (Math.abs(r.x - state.carrot.x) > REACH) return false;
	give(state, id);
	return true;
}

/**
 * Is the carrot holder close enough for runner `id` to take it?
 *
 * @param {State} state
 * @param {number} id
 */
export function canTake(state, id) {
	const c = state.carrot;
	if (c.at !== 'held' || c.holder === id || c.guard > 0) return false;
	const me = runner(state, id);
	const them = runner(state, c.holder);
	if (!canAct(me) || !canAct(them)) return false;
	return Math.abs(me.x - them.x) < TAKE_RANGE && Math.abs(me.y - them.y) < 70;
}

/**
 * @param {State} state
 * @param {number} id
 * @returns {boolean}
 */
export function take(state, id) {
	if (!canTake(state, id)) return false;
	give(state, id);
	return true;
}

/**
 * Drop the carrot on the ground at `x`.
 *
 * @param {State} state
 * @param {number} x
 */
export function drop(state, x) {
	state.carrot.at = 'ground';
	state.carrot.x = x;
	state.carrot.holder = -1;
	state.carrot.guard = 0;
}

/**
 * @param {State} state
 * @param {number} id
 */
function give(state, id) {
	state.carrot.at = 'held';
	state.carrot.holder = id;
	state.carrot.x = runner(state, id).x;
	state.carrot.guard = STEAL_GUARD_MS;
}

/**
 * Where the carrot is drawn / targeted in the world, if it's visible at all.
 *
 * @param {State} state
 * @returns {{ x: number, y: number } | null}
 */
export function carrotPos(state) {
	const c = state.carrot;
	if (c.at === 'ground') return { x: c.x, y: GROUND_Y };
	if (c.at === 'held') {
		const r = runner(state, c.holder);
		return { x: r.x, y: r.y };
	}
	return null;
}
