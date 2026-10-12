/**
 * The race course: a seeded strip of obstacles (spikes, fire pits, water
 * pits, trees, smashers), hiding bushes (one hides the golden carrot), and a
 * finish line. Everything here is a pure function of the seed plus the race
 * clock — the moving parts (smashers, flames) are derived from `t`, never
 * stored — so two clients that share a seed and a clock agree on the course
 * without sending any of it.
 */

import {
	FLAME_H,
	GROUND_Y,
	PIT_LIP,
	SMASHER_BLOCK_H,
	SMASHER_LIFT,
	SMASHER_W,
	SPIKE_H,
	START_X,
	TREE_TRUNK_HW,
} from './constants.js';
import { mulberry32, range } from './rng.js';

/** @typedef {'spikes' | 'fire' | 'water' | 'tree' | 'smasher'} ObstacleKind */

/**
 * @typedef {object} Obstacle
 * @property {ObstacleKind} kind
 * @property {number} x0 Left edge of everything that can hurt.
 * @property {number} x1 Right edge.
 * @property {number} h Tree height (0 for other kinds).
 * @property {number} period Smasher cycle length in ms (0 for other kinds).
 * @property {number} phase Smasher/flame phase offset in ms.
 */

/**
 * @typedef {object} Course
 * @property {number} seed
 * @property {Obstacle[]} obstacles Sorted left → right, never overlapping.
 * @property {number[]} spots Bush centre X positions, left → right.
 * @property {number} carrotSpot Index into `spots` of the bush hiding the carrot.
 * @property {number} finishX
 * @property {number} length World width — runners are clamped inside it.
 */

/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} Box */

export const OBSTACLE_COUNT = 36;
export const SPOT_COUNT = 9;

/** @type {ObstacleKind[]} */
const KINDS = ['spikes', 'fire', 'water', 'tree', 'smasher'];

/**
 * @param {number} seed
 * @returns {Course}
 */
export function generateCourse(seed) {
	const rng = mulberry32(seed);
	/** @type {Obstacle[]} */
	const obstacles = [];
	let x = START_X + 320;
	/** @type {ObstacleKind | null} */
	let prev = null;
	for (let i = 0; i < OBSTACLE_COUNT; i++) {
		// Open gently with spikes, then never the same thing twice in a row.
		/** @type {ObstacleKind} */
		let kind = 'spikes';
		if (i > 0) {
			const pool = KINDS.filter((k) => k !== prev);
			kind = /** @type {ObstacleKind} */ (pool[Math.floor(rng() * pool.length)]);
		}
		const ob = makeObstacle(kind, x, rng);
		obstacles.push(ob);
		prev = kind;
		x = ob.x1 + range(rng, 270, 420);
	}

	// Bushes sit mid-way along the flat stretches before obstacles 1..n-2.
	/** @type {number[]} */
	const gapIdx = [];
	for (let i = 1; i < OBSTACLE_COUNT - 1; i++) gapIdx.push(i);
	for (let i = gapIdx.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		const a = /** @type {number} */ (gapIdx[i]);
		gapIdx[i] = /** @type {number} */ (gapIdx[j]);
		gapIdx[j] = a;
	}
	const chosen = gapIdx.slice(0, SPOT_COUNT).sort((a, b) => a - b);
	const spots = chosen.map((i) => {
		const left = /** @type {Obstacle} */ (obstacles[i - 1]);
		const right = /** @type {Obstacle} */ (obstacles[i]);
		return Math.round((left.x1 + right.x0) / 2);
	});
	// Never the very first bush — make them look a little.
	const carrotSpot = 1 + Math.floor(rng() * (SPOT_COUNT - 1));

	const last = /** @type {Obstacle} */ (obstacles[obstacles.length - 1]);
	const finishX = Math.round(last.x1 + 360);
	return { seed, obstacles, spots, carrotSpot, finishX, length: finishX + 420 };
}

/**
 * @param {ObstacleKind} kind
 * @param {number} x Left edge.
 * @param {() => number} rng
 * @returns {Obstacle}
 */
function makeObstacle(kind, x, rng) {
	const base = { kind, x0: x, x1: x, h: 0, period: 0, phase: Math.floor(rng() * 4000) };
	switch (kind) {
		case 'spikes':
			base.x1 = x + Math.round(range(rng, 3, 7)) * 18;
			break;
		case 'fire':
			base.x1 = x + Math.round(range(rng, 90, 170));
			break;
		case 'water':
			base.x1 = x + Math.round(range(rng, 110, 190));
			break;
		case 'tree': {
			base.h = Math.round(range(rng, 105, 145));
			base.x1 = x + Math.round(base.h * 0.64);
			break;
		}
		case 'smasher':
			base.x1 = x + SMASHER_W;
			base.period = Math.round(range(rng, 2600, 3400));
			base.phase = Math.floor(rng() * base.period);
			break;
	}
	return base;
}

/**
 * How high a smasher's block is lifted off the ground at race time `t`:
 * waits up, slams down, rests, then grinds back up.
 *
 * @param {Obstacle} ob
 * @param {number} t
 * @returns {number} 0 (down) .. SMASHER_LIFT (up).
 */
export function smasherLift(ob, t) {
	const u = ((((t + ob.phase) % ob.period) + ob.period) % ob.period) / ob.period;
	if (u < 0.42) return SMASHER_LIFT;
	if (u < 0.48) {
		const k = (u - 0.42) / 0.06;
		return SMASHER_LIFT * (1 - k * k);
	}
	if (u < 0.68) return 0;
	const k = (u - 0.68) / 0.32;
	return SMASHER_LIFT * k * k * (3 - 2 * k);
}

/**
 * Flame height over a fire pit at race time `t`.
 *
 * @param {Obstacle} ob
 * @param {number} t
 */
export function flameHeight(ob, t) {
	return FLAME_H * (0.55 + 0.45 * Math.sin((t + ob.phase) / 260));
}

/**
 * Everything on an obstacle that bonks a runner at race time `t`. Boxes are a
 * touch inside the drawn shapes — near misses should feel like wins. Pits
 * also swallow a runner who falls in; that's checked separately (`pitAt`).
 *
 * @param {Obstacle} ob
 * @param {number} t
 * @returns {Box[]}
 */
export function obstacleBoxes(ob, t) {
	switch (ob.kind) {
		case 'spikes':
			return [{ x0: ob.x0 + 4, y0: GROUND_Y - SPIKE_H + 4, x1: ob.x1 - 4, y1: GROUND_Y }];
		case 'fire':
			// Inset from the lips so a bunny standing at the edge is safe.
			return [
				{
					x0: ob.x0 + 14,
					y0: GROUND_Y - flameHeight(ob, t),
					x1: ob.x1 - 14,
					y1: GROUND_Y + 60,
				},
			];
		case 'water':
			return [];
		case 'tree': {
			const c = (ob.x0 + ob.x1) / 2;
			const h = ob.h;
			return [
				{
					x0: c - TREE_TRUNK_HW,
					y0: GROUND_Y - h * 0.3,
					x1: c + TREE_TRUNK_HW,
					y1: GROUND_Y,
				},
				{
					x0: c - h * 0.28,
					y0: GROUND_Y - h * 0.6,
					x1: c + h * 0.28,
					y1: GROUND_Y - h * 0.3,
				},
				{
					x0: c - h * 0.19,
					y0: GROUND_Y - h * 0.82,
					x1: c + h * 0.19,
					y1: GROUND_Y - h * 0.6,
				},
				{ x0: c - h * 0.08, y0: GROUND_Y - h, x1: c + h * 0.08, y1: GROUND_Y - h * 0.82 },
			];
		}
		case 'smasher': {
			const bottom = GROUND_Y - smasherLift(ob, t);
			return [{ x0: ob.x0 + 3, y0: bottom - SMASHER_BLOCK_H, x1: ob.x1 - 3, y1: bottom }];
		}
	}
}

/**
 * The pit (fire or water) whose open mouth is under `x`, if any. The lips
 * count as solid ground so a toe-hold landing still lands.
 *
 * @param {Course} course
 * @param {number} x
 * @returns {Obstacle | null}
 */
export function pitAt(course, x) {
	for (const ob of course.obstacles) {
		if (ob.kind !== 'fire' && ob.kind !== 'water') continue;
		if (x > ob.x0 + PIT_LIP && x < ob.x1 - PIT_LIP) return ob;
	}
	return null;
}

/**
 * Where a runner snaps back to after bonking obstacle `k`: just before the
 * obstacle before it ("each loss goes back one obstacle").
 *
 * @param {Course} course
 * @param {number} k
 */
export function respawnX(course, k) {
	if (k <= 0) return START_X;
	const ob = /** @type {Obstacle} */ (course.obstacles[k - 1]);
	return ob.x0 - 70;
}

/**
 * Where a dropped carrot lands: on the ground right in front of obstacle `k`,
 * the one its holder didn't make it past.
 *
 * @param {Course} course
 * @param {number} k
 */
export function dropX(course, k) {
	const ob = /** @type {Obstacle} */ (course.obstacles[k]);
	return ob.x0 - 45;
}

/**
 * Index of the next obstacle a runner at `x` heading `dir` will meet (one it
 * isn't already past), or -1.
 *
 * @param {Course} course
 * @param {number} x
 * @param {number} dir
 */
export function nextObstacle(course, x, dir) {
	const obs = course.obstacles;
	if (dir > 0) {
		for (let i = 0; i < obs.length; i++) {
			if (/** @type {Obstacle} */ (obs[i]).x1 > x) return i;
		}
		return -1;
	}
	for (let i = obs.length - 1; i >= 0; i--) {
		if (/** @type {Obstacle} */ (obs[i]).x0 < x) return i;
	}
	return -1;
}

/**
 * How many obstacles lie fully behind `x` — the runner's progress count.
 *
 * @param {Course} course
 * @param {number} x
 */
export function obstaclesPassed(course, x) {
	let n = 0;
	for (const ob of course.obstacles) if (ob.x1 < x) n++;
	return n;
}
