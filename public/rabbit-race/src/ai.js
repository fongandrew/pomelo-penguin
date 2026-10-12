/**
 * The CPU rival's brain. Each time it's standing still it picks a goal (the
 * nearest unsearched bush, the dropped carrot, the carrot holder, or the
 * finish line), then plans one hop toward it by flying candidate jumps through
 * the same predictor the player's dotted line uses — so it respects smasher
 * timing and tree heights for free — and fumbles the charge a little so it can
 * be beaten. It only *decides*; game.js carries the intent out, through the
 * same verbs the player's input uses.
 */

import { canTake } from './carrot.js';
import {
	AI_BLUNDER,
	AI_ERR,
	AI_TAKE_DELAY,
	AI_THINK_MS,
	CHARGE_TIME,
	REACH,
	TAKE_RANGE,
} from './constants.js';
import { nextObstacle } from './course.js';
import { predict } from './physics.js';
import { range } from './rng.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Runner} Runner */
/** @typedef {import('./course.js').Course} Course */
/** @typedef {import('./course.js').Obstacle} Obstacle */

/**
 * @typedef {{ type: 'hop', dir: number, c: number }
 * 	| { type: 'search', spot: number }
 * 	| { type: 'pickup' }
 * 	| { type: 'take' }} Intent
 */

/**
 * @param {State} state
 * @param {Runner} r
 * @param {number} dt
 * @returns {Intent | null}
 */
export function think(state, r, dt) {
	const ai = r.ai;
	if (!ai || r.hurtMs > 0 || !r.grounded || r.charge) return null;

	// A short "reaction time" before snatching the carrot off a neighbour.
	if (canTake(state, r.id)) {
		ai.takeTimer += dt;
		if (ai.takeTimer >= AI_TAKE_DELAY) {
			ai.takeTimer = 0;
			return { type: 'take' };
		}
		return null;
	}
	ai.takeTimer = 0;

	ai.wait -= dt;
	if (ai.wait > 0) return null;

	const carrot = state.carrot;
	const near = REACH * 0.7;
	/** @type {number} */
	let goal;
	if (carrot.at === 'hidden') {
		const spot = nearestUnsearched(state, r.x);
		if (spot < 0) {
			goal = state.course.finishX + 80;
		} else {
			goal = /** @type {number} */ (state.course.spots[spot]);
			if (Math.abs(goal - r.x) <= near) {
				ai.wait = range(ai.rng, AI_THINK_MS[0], AI_THINK_MS[1]);
				return { type: 'search', spot };
			}
		}
	} else if (carrot.at === 'ground') {
		goal = carrot.x;
		if (Math.abs(goal - r.x) <= near) {
			ai.wait = range(ai.rng, AI_THINK_MS[0], AI_THINK_MS[1]);
			return { type: 'pickup' };
		}
	} else if (carrot.holder === r.id) {
		goal = state.course.finishX + 80;
	} else {
		const holder = /** @type {Runner} */ (state.runners[carrot.holder]);
		goal = holder.x;
		// Close enough already: hover and wait for the take window.
		if (Math.abs(goal - r.x) < TAKE_RANGE * 0.6) {
			ai.wait = 120;
			return null;
		}
	}

	const plan = planHop(state, r.x, goal);
	if (!plan) {
		ai.wait = 120;
		return null;
	}
	ai.wait = range(ai.rng, AI_THINK_MS[0], AI_THINK_MS[1]);
	let c = plan.c + (ai.rng() * 2 - 1) * AI_ERR;
	if (ai.rng() < AI_BLUNDER) c += (ai.rng() < 0.5 ? -1 : 1) * 0.15;
	return { type: 'hop', dir: plan.dir, c: Math.max(0, Math.min(1, c)) };
}

/**
 * Index of the unsearched bush nearest `x`, or -1.
 *
 * @param {State} state
 * @param {number} x
 */
export function nearestUnsearched(state, x) {
	let best = -1;
	let bestD = Infinity;
	state.course.spots.forEach((sx, i) => {
		if (state.spots[i]?.searched) return;
		const d = Math.abs(sx - x);
		if (d < bestD) {
			bestD = d;
			best = i;
		}
	});
	return best;
}

/**
 * Pick one hop from `x` toward `goal`. With an obstacle in the way: clear it
 * if a clean jump exists from here, else hop to its launch spot first.
 * Candidates are flown through the predictor, launched at the time the charge
 * would finish, so smasher timing is respected.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} goal
 * @returns {{ dir: number, c: number } | null}
 */
export function planHop(state, x, goal) {
	const course = state.course;
	const dir = goal >= x ? 1 : -1;
	const k = nextObstacle(course, x, dir);
	const ob = k >= 0 ? course.obstacles[k] : undefined;
	const blocking = ob && (dir > 0 ? ob.x0 < goal : ob.x1 > goal);
	if (!ob || !blocking) {
		if (Math.abs(goal - x) < 30) return null;
		return bestHop(state, x, dir, goal, () => true);
	}
	const near = dir > 0 ? ob.x0 : ob.x1;
	const far = dir > 0 ? ob.x1 : ob.x0;
	const clear = bestHop(state, x, dir, far + dir * 60, (lx) => dir * (lx - far) > 20);
	if (clear) return clear;
	const launch = launchDist(course, ob, dir);
	const spot = near - dir * launch;
	if (Math.abs(spot - x) < 25) {
		// At the launch spot with no clean jump: a smasher just needs waiting
		// out; anything else means we're boxed in, so back off and retry.
		if (ob.kind === 'smasher' || dir * (near - x) > launch) return null;
		const back = near - dir * (launch + 80);
		return bestHop(state, x, -dir, back, (lx) => dir * (lx - near) < -10);
	}
	const hdir = spot >= x ? 1 : -1;
	return bestHop(state, x, hdir, spot, (lx) => dir * (lx - near) < -10);
}

/**
 * The candidate charge whose clean landing (passing `accept`) ends closest
 * to `target`.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} dir
 * @param {number} target
 * @param {(landX: number) => boolean} accept
 * @returns {{ dir: number, c: number } | null}
 */
function bestHop(state, x, dir, target, accept) {
	const course = state.course;
	let bestC = -1;
	let bestScore = Infinity;
	for (let c = 0; c <= 1.0001; c += 0.025) {
		const p = predict(course, x, c, dir, state.t + c * CHARGE_TIME, 0);
		if (!p.end || !p.end.ok || standsInHarm(course, p.end.x) || !accept(p.end.x)) continue;
		const score = Math.abs(p.end.x - target);
		if (score < bestScore) {
			bestScore = score;
			bestC = c;
		}
	}
	return bestC < 0 ? null : { dir, c: Math.min(1, bestC) };
}

/** @type {WeakMap<Obstacle, Map<number, number>>} */
const launchCache = new WeakMap();

/**
 * How far before an obstacle's near edge to stand for the most forgiving
 * clearing jump — the distance with the widest range of charges that land
 * clean. Smashers are a timing puzzle instead: walk right up and wait.
 *
 * @param {Course} course
 * @param {Obstacle} ob
 * @param {number} dir
 */
export function launchDist(course, ob, dir) {
	if (ob.kind === 'smasher') return 40;
	let byDir = launchCache.get(ob);
	if (!byDir) {
		byDir = new Map();
		launchCache.set(ob, byDir);
	}
	const hit = byDir.get(dir);
	if (hit !== undefined) return hit;
	const near = dir > 0 ? ob.x0 : ob.x1;
	const far = dir > 0 ? ob.x1 : ob.x0;
	let best = 60;
	let bestN = 0;
	for (let d = 50; d <= 260; d += 10) {
		const from = near - dir * d;
		let n = 0;
		for (let c = 0; c <= 1.0001; c += 0.025) {
			const p = predict(course, from, c, dir, 0, 0);
			if (p.end && p.end.ok && dir * (p.end.x - far) > 20 && !standsInHarm(course, p.end.x))
				n++;
		}
		if (n > bestN) {
			bestN = n;
			best = d;
		}
	}
	byDir.set(dir, best);
	return best;
}

/**
 * Landing inside an obstacle's footprint (under a smasher or a tree) is a
 * bonk waiting to happen even if the landing itself is clean.
 *
 * @param {Course} course
 * @param {number} x
 */
function standsInHarm(course, x) {
	for (const ob of course.obstacles) {
		if (x > ob.x0 - 16 && x < ob.x1 + 16) return true;
	}
	return false;
}
