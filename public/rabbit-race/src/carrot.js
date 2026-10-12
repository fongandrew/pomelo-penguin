/**
 * The golden carrot — the race's contested state. It starts hidden in a bush;
 * a runner who searches the right bush gets it, a bonked holder drops it in
 * front of the obstacle they missed, a runner close to the holder can take it,
 * and the holder wins by carrying it over the finish line.
 *
 * Every change is a **claim** run through `applyClaim`, a pure reducer over a
 * `Contest`. Solo play applies claims straight away. Online, every client
 * replays the same claims in the relay's order, so they all agree on who has
 * the carrot: a claim that has stopped making sense by the time it's applied
 * (two bunnies grabbing the same dropped carrot) is simply refused, and the
 * loser's screen rolls back. Claims never check distances — the claimant
 * checked that locally before sending (`canSearch`, `canPickUp`, `canTake`);
 * cheating is out of scope.
 */

import { REACH, STEAL_GUARD_MS, TAKE_RANGE } from './constants.js';
import { groundAt } from './course.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Runner} Runner */

/**
 * @typedef {object} Carrot
 * @property {'hidden' | 'ground' | 'held'} at
 * @property {number} x Where it lies when `at` is 'ground'.
 * @property {number} holder Runner id while held, else -1.
 * @property {number} since Race time (ms) it last changed hands — the take guard.
 */

/**
 * @typedef {object} Contest
 * @property {Carrot} carrot
 * @property {boolean[]} searched One per bush.
 * @property {number} winner Runner id who finished with the carrot, or -1.
 */

/**
 * @typedef {{ type: 'search', spot: number }
 * 	| { type: 'pickup' }
 * 	| { type: 'take', from: number }
 * 	| { type: 'drop', x: number }
 * 	| { type: 'finish' }} Claim
 */

/**
 * @param {number} spots
 * @returns {Contest}
 */
export function freshContest(spots) {
	return {
		carrot: { at: 'hidden', x: 0, holder: -1, since: -Infinity },
		searched: Array.from({ length: spots }, () => false),
		winner: -1,
	};
}

/**
 * @param {Contest} c
 * @returns {Contest}
 */
export function cloneContest(c) {
	return { carrot: { ...c.carrot }, searched: [...c.searched], winner: c.winner };
}

/**
 * Apply one claim by runner `by` at race time `t`. Returns false (and leaves
 * the contest untouched) when the claim no longer holds.
 *
 * @param {Contest} c
 * @param {number} carrotSpot The bush the carrot hides in (from the course seed).
 * @param {Claim} claim
 * @param {number} by
 * @param {number} t
 * @returns {boolean}
 */
export function applyClaim(c, carrotSpot, claim, by, t) {
	if (c.winner >= 0) return false;
	const carrot = c.carrot;
	switch (claim.type) {
		case 'search': {
			if (c.searched[claim.spot] !== false) return false;
			c.searched[claim.spot] = true;
			if (carrot.at === 'hidden' && claim.spot === carrotSpot) give(carrot, by, t);
			return true;
		}
		case 'pickup':
			if (carrot.at !== 'ground') return false;
			give(carrot, by, t);
			return true;
		case 'take':
			if (carrot.at !== 'held' || carrot.holder !== claim.from || claim.from === by) {
				return false;
			}
			if (t - carrot.since < STEAL_GUARD_MS) return false;
			give(carrot, by, t);
			return true;
		case 'drop':
			if (carrot.at !== 'held' || carrot.holder !== by) return false;
			carrot.at = 'ground';
			carrot.x = claim.x;
			carrot.holder = -1;
			carrot.since = t;
			return true;
		case 'finish':
			if (carrot.at !== 'held' || carrot.holder !== by) return false;
			c.winner = by;
			return true;
	}
}

/**
 * @param {Carrot} carrot
 * @param {number} by
 * @param {number} t
 */
function give(carrot, by, t) {
	carrot.at = 'held';
	carrot.holder = by;
	carrot.since = t;
}

/**
 * @param {State} state
 * @param {number} id
 * @returns {Runner | undefined}
 */
function runner(state, id) {
	return state.runners[id];
}

/**
 * Can runner `id` act (search, grab, take) right now?
 *
 * @param {Runner | undefined} r
 * @returns {r is Runner}
 */
function canAct(r) {
	return !!r && r.hurtMs <= 0;
}

/**
 * How far above or below a hiding place a runner can still reach it: a tree
 * can be searched from the ground beside it or from on top of it; a bush or a
 * carrot lying on a platform has to be reached at its own level.
 *
 * @param {import('./course.js').Spot} s
 */
function reachY(s) {
	return s.kind === 'tree' ? s.h + 30 : 90;
}

/**
 * Is hiding place `spot` within reach of runner `id`?
 *
 * @param {State} state
 * @param {number} id
 * @param {number} spot
 */
export function canSearch(state, id, spot) {
	const r = runner(state, id);
	const s = state.course.spots[spot];
	if (!canAct(r) || !s) return false;
	return Math.abs(r.x - s.x) <= REACH && Math.abs(r.y - s.y) <= reachY(s);
}

/**
 * Is the dropped carrot within reach of runner `id`?
 *
 * @param {State} state
 * @param {number} id
 */
export function canPickUp(state, id) {
	const r = runner(state, id);
	const c = state.contest.carrot;
	if (!canAct(r) || c.at !== 'ground') return false;
	return Math.abs(r.x - c.x) <= REACH && Math.abs(r.y - groundAt(state.course, c.x)) <= 90;
}

/**
 * Is the carrot holder close enough for runner `id` to take it?
 *
 * @param {State} state
 * @param {number} id
 */
export function canTake(state, id) {
	const c = state.contest.carrot;
	if (c.at !== 'held' || c.holder === id || state.t - c.since < STEAL_GUARD_MS) return false;
	const me = runner(state, id);
	const them = runner(state, c.holder);
	if (!canAct(me) || !canAct(them)) return false;
	return Math.abs(me.x - them.x) < TAKE_RANGE && Math.abs(me.y - them.y) < 70;
}

/**
 * Where the carrot is drawn / targeted in the world, if it's visible at all.
 *
 * @param {State} state
 * @returns {{ x: number, y: number } | null}
 */
export function carrotPos(state) {
	const c = state.contest.carrot;
	if (c.at === 'ground') return { x: c.x, y: groundAt(state.course, c.x) };
	if (c.at === 'hidden') {
		// A carrot lying out in the open is visible before anyone grabs it.
		const s = state.course.spots[state.course.carrotSpot];
		return s && s.kind === 'open' ? { x: s.x, y: s.y } : null;
	}
	if (c.at === 'held') {
		const r = runner(state, c.holder);
		return r ? { x: r.x, y: r.y } : null;
	}
	return null;
}
