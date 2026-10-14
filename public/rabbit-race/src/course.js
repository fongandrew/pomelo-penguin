/**
 * The race course: seeded terrain plus the things on it.
 *
 * - **Ground** is a height map: contiguous segments left → right. A flat
 *   segment is level ground; a sloped one is a **slide** (you can't stand on
 *   it — you slide downhill). Most slides run downhill the way you're going;
 *   a **backward slide** climbs instead, so it keeps sliding you back until
 *   you hop up it. A jump in height between segments is a step,
 *   drawn as Mario-style blocks, and its face is a wall you bounce off. A
 *   `pit` segment has no floor (fire or water at the bottom).
 * - **Blocks** are solid boxes standing on or floating above the ground:
 *   floating planks and trees. Land on top, bounce off the sides, bump
 *   your head from below — none of it hurts.
 * - **Obstacles** are the hazards that bonk you back one obstacle: spikes,
 *   fire and water pits, smashers. Each sits on flat ground with a flat
 *   approach in front of it (where you respawn and the carrot drops).
 * - **Spots** are where the golden carrot might be: bushes and trees to
 *   search, and sometimes a hilltop or platform where it just sits in view.
 *
 * Everything is a pure function of the seed plus the race clock (smashers,
 * flames), so two clients that share a seed agree without sending any of it.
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
} from './constants.js';
import { mulberry32, range } from './rng.js';

/** @typedef {'spikes' | 'fire' | 'water' | 'smasher'} ObstacleKind */

/**
 * @typedef {object} Obstacle
 * @property {ObstacleKind} kind
 * @property {number} x0 Left edge of everything that can hurt.
 * @property {number} x1 Right edge.
 * @property {number} y Height of the ground it sits on (the pit's lip for pits).
 * @property {number} period Smasher cycle length in ms (0 for other kinds).
 * @property {number} phase Smasher/flame phase offset in ms.
 */

/**
 * @typedef {object} Seg
 * @property {number} x0
 * @property {number} x1
 * @property {number} y0 Ground height at x0.
 * @property {number} y1 Ground height at x1 (≠ y0 on a slide).
 * @property {boolean} pit No floor (a fire or water pit).
 */

/**
 * @typedef {object} Block
 * @property {'platform' | 'tree'} kind
 * @property {number} x0
 * @property {number} y0 Top.
 * @property {number} x1
 * @property {number} y1 Bottom.
 */

/** @typedef {'bush' | 'tree' | 'open'} SpotKind */

/**
 * @typedef {object} Spot
 * @property {SpotKind} kind 'open' = the carrot lies in plain view (only ever the carrot's spot).
 * @property {number} x
 * @property {number} y The ground (or block top) it stands on.
 * @property {number} h Tree height (0 otherwise).
 */

/**
 * @typedef {object} Course
 * @property {number} seed
 * @property {Seg[]} ground Contiguous, left → right, covering [0, length].
 * @property {Block[]} blocks
 * @property {Obstacle[]} obstacles Sorted left → right, never overlapping.
 * @property {Spot[]} spots Left → right.
 * @property {number} carrotSpot Index into `spots` of where the carrot is.
 * @property {number} finishX
 * @property {number} length World width — runners are clamped inside it.
 */

/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} Box */

export const OBSTACLE_COUNT = 36;

/** Bushes to scatter (trees add more hiding places on top of these). */
export const BUSH_COUNT = 8;

/** One Mario block: the unit of every step. */
export const TILE = 48;

/** The highest the ground ever climbs above the base line. */
export const MAX_RAISE = 6 * TILE;

/** Tree collision half-width (trunk plus the dense middle of the canopy). */
export const TREE_HW = 20;

/** Flat ground before a hazard: room to respawn and to set up a jump. */
const APPROACH = /** @type {[number, number]} */ ([150, 230]);

/** After a slide, a shorter approach — a fast slide can carry you in. */
const SLIDE_APPROACH = /** @type {[number, number]} */ ([90, 130]);

/** @type {ObstacleKind[]} */
const KINDS = ['spikes', 'fire', 'water', 'smasher'];

/** @typedef {'none' | 'steps' | 'hill' | 'slide' | 'backslide' | 'tree' | 'platform'} Feature */

/** @type {Feature[]} */
const FEATURES = ['none', 'steps', 'hill', 'slide', 'backslide', 'tree', 'platform'];

/**
 * @param {number} seed
 * @returns {Course}
 */
export function generateCourse(seed) {
	const rng = mulberry32(seed);
	/** @type {Seg[]} */
	const ground = [];
	/** @type {Block[]} */
	const blocks = [];
	/** @type {Obstacle[]} */
	const obstacles = [];
	/** @type {{ x: number, y: number }[]} Middle of each flat stretch long enough for a bush. */
	const bushSites = [];
	/** @type {Spot[]} */
	const trees = [];
	/** @type {Spot[]} Hilltops and platform tops: where the carrot may lie in view. */
	const opens = [];

	let x = 0;
	let h = GROUND_Y;

	/** @param {number} len */
	const flat = (len) => {
		const l = Math.round(len);
		ground.push({ x0: x, x1: x + l, y0: h, y1: h, pit: false });
		x += l;
	};
	/**
	 * @param {number} to
	 * @param {number} len
	 */
	const slide = (to, len) => {
		const l = Math.round(len);
		ground.push({ x0: x, x1: x + l, y0: h, y1: to, pit: false });
		x += l;
		h = to;
	};
	/** @param {number} tiles Positive = up. */
	const step = (tiles) => {
		h = Math.max(GROUND_Y - MAX_RAISE, Math.min(GROUND_Y, h - tiles * TILE));
	};
	/**
	 * A staircase up `tiles` blocks, one or two blocks per step (any single
	 * step is one a full hop clears), with a landing on each.
	 *
	 * @param {number} tiles
	 */
	const climb = (tiles) => {
		let left = Math.min(tiles, Math.round((h - (GROUND_Y - MAX_RAISE)) / TILE));
		while (left > 0) {
			const up = left >= 2 && rng() < 0.6 ? 2 : 1;
			step(up);
			left -= up;
			flat(range(rng, 90, 140));
		}
	};
	/** How many blocks the ground sits above the base line. */
	const level = () => Math.round((GROUND_Y - h) / TILE);
	/** A flat stretch, remembered as a place a bush could grow. */
	const runout = () => {
		const l = range(rng, 150, 220);
		bushSites.push({ x: Math.round(x + l / 2), y: h });
		flat(l);
	};

	/**
	 * Lay one terrain feature; returns true when it ends on a slide (so the
	 * hazard after it gets the short approach).
	 *
	 * @param {Feature} f
	 */
	const feature = (f) => {
		switch (f) {
			case 'none':
				return false;
			case 'steps': {
				// Up (or back down when already high), with a landing between steps.
				const dir = h <= GROUND_Y - 2 * TILE || (h < GROUND_Y && rng() < 0.5) ? -1 : 1;
				step(dir * (rng() < 0.6 ? 1 : 2));
				flat(range(rng, 110, 170));
				if (rng() < 0.5) {
					step(dir);
					flat(range(rng, 110, 170));
				}
				return false;
			}
			case 'hill': {
				// Climb a staircase, a flat top (the carrot may sit up here), then
				// one long slide all the way down. Some hills are big.
				const base = h;
				const big = rng() < 0.4;
				climb(big ? 3 + Math.floor(rng() * 3) : 1 + Math.floor(rng() * 2));
				if (h === base) {
					// Already as high as it goes: just slide down from here.
					step(-1);
				}
				const top = range(rng, 110, 160);
				opens.push({ kind: 'open', x: Math.round(x + top / 2), y: h, h: 0 });
				flat(top);
				const drop = base - h;
				if (drop > 0) slide(base, drop * range(rng, 2.2, 2.8));
				return drop > 0;
			}
			case 'slide': {
				// A slide down to a lower level; climb first if there's no room.
				// Sometimes a big one, two to four blocks tall.
				const want = rng() < 0.4 ? 2 + Math.floor(rng() * 3) : 1 + Math.floor(rng() * 2);
				if (level() < want) climb(want - level());
				const to = Math.min(GROUND_Y, h + TILE * Math.min(want, level()));
				slide(to, (to - h) * range(rng, 2.2, 2.8));
				return true;
			}
			case 'backslide': {
				// A slide that climbs the way you're going: stand on it and it
				// carries you back. Hop up it (or clear it in one go) to the top,
				// then drop off a ledge on the far side.
				const rise = 1 + Math.floor(rng() * 3);
				if (level() + rise > MAX_RAISE / TILE) {
					step(-(level() + rise - MAX_RAISE / TILE));
					flat(range(rng, 100, 140));
				}
				slide(h - rise * TILE, rise * TILE * range(rng, 2.2, 2.8));
				const top = range(rng, 100, 150);
				opens.push({ kind: 'open', x: Math.round(x + top / 2), y: h, h: 0 });
				flat(top);
				if (rng() < 0.6) {
					step(-rise);
					flat(range(rng, 90, 130));
				}
				return false;
			}
			case 'tree': {
				const th = Math.round(range(rng, 110, 150));
				flat(range(rng, 60, 90));
				const cx = x + TREE_HW;
				blocks.push({
					kind: 'tree',
					x0: cx - TREE_HW,
					y0: h - th,
					x1: cx + TREE_HW,
					y1: h,
				});
				trees.push({ kind: 'tree', x: cx, y: h, h: th });
				flat(TREE_HW * 2);
				flat(range(rng, 60, 90));
				return false;
			}
			case 'platform': {
				// A floating plank.
				const lift = Math.round(range(rng, 100, 140));
				const w = Math.round(range(rng, 90, 140));
				flat(range(rng, 60, 90));
				blocks.push({
					kind: 'platform',
					x0: x,
					y0: h - lift,
					x1: x + w,
					y1: h - lift + 16,
				});
				opens.push({ kind: 'open', x: Math.round(x + w / 2), y: h - lift, h: 0 });
				flat(w);
				flat(range(rng, 60, 90));
				return false;
			}
		}
	};

	flat(START_X + 260);
	/** @type {ObstacleKind | null} */
	let prevKind = null;
	/** @type {Feature} */
	let prevFeature = 'none';
	for (let i = 0; i < OBSTACLE_COUNT; i++) {
		if (i > 0) runout();
		// A gentle start: the first couple of gaps are plain ground.
		/** @type {Feature} */
		let f = 'none';
		if (i >= 2) {
			const pool = FEATURES.filter((k) => k !== prevFeature || k === 'none');
			f = /** @type {Feature} */ (pool[Math.floor(rng() * pool.length)]);
		}
		prevFeature = f;
		const slid = feature(f);
		const approach = slid ? SLIDE_APPROACH : APPROACH;
		flat(range(rng, approach[0], approach[1]));

		// Open gently with spikes, then never the same hazard twice in a row.
		/** @type {ObstacleKind} */
		let kind = 'spikes';
		if (i > 0) {
			const pool = KINDS.filter((k) => k !== prevKind);
			kind = /** @type {ObstacleKind} */ (pool[Math.floor(rng() * pool.length)]);
		}
		prevKind = kind;
		obstacles.push(placeObstacle(kind, x, h, rng, ground));
		x = /** @type {Seg} */ (ground[ground.length - 1]).x1;
	}
	runout();
	// The finish stands on level ground; the course ends a little past it.
	flat(140);
	const finishX = x;
	flat(420);

	// Hiding places: bushes on flat stretches, and every tree.
	const bushes = pickSome(bushSites, BUSH_COUNT, rng).map(
		(s) => /** @type {Spot} */ ({ kind: 'bush', x: s.x, y: s.y, h: 0 }),
	);
	/** @type {Spot[]} */
	const spots = [...bushes, ...trees].sort((a, b) => a.x - b.x);
	// Sometimes the carrot just sits out in the open on a hilltop or platform.
	let carrotSpot;
	const open = opens[Math.floor(rng() * opens.length)];
	if (open && rng() < 0.3) {
		spots.push(open);
		spots.sort((a, b) => a.x - b.x);
		carrotSpot = spots.indexOf(open);
	} else {
		// Never the very first hiding place — make them look a little.
		carrotSpot = 1 + Math.floor(rng() * (spots.length - 1));
	}

	return { seed, ground, blocks, obstacles, spots, carrotSpot, finishX, length: x };
}

/**
 * Lay a hazard at `x` on ground of height `h`, adding its ground segment.
 *
 * @param {ObstacleKind} kind
 * @param {number} x
 * @param {number} h
 * @param {() => number} rng
 * @param {Seg[]} ground
 * @returns {Obstacle}
 */
function placeObstacle(kind, x, h, rng, ground) {
	let w = SMASHER_W;
	if (kind === 'spikes') w = Math.round(range(rng, 3, 7)) * 18;
	else if (kind === 'fire') w = Math.round(range(rng, 90, 170));
	else if (kind === 'water') w = Math.round(range(rng, 110, 190));
	const pit = kind === 'fire' || kind === 'water';
	ground.push({ x0: x, x1: x + w, y0: h, y1: h, pit });
	const period = kind === 'smasher' ? Math.round(range(rng, 2600, 3400)) : 0;
	const phase = Math.floor(rng() * (period || 4000));
	return { kind, x0: x, x1: x + w, y: h, period, phase };
}

/**
 * @template T
 * @param {T[]} items
 * @param {number} n
 * @param {() => number} rng
 * @returns {T[]}
 */
function pickSome(items, n, rng) {
	const pool = [...items];
	for (let i = pool.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		const a = /** @type {T} */ (pool[i]);
		pool[i] = /** @type {T} */ (pool[j]);
		pool[j] = a;
	}
	return pool.slice(0, n);
}

/**
 * The ground segment under `x` (binary search).
 *
 * @param {Course} course
 * @param {number} x
 * @returns {Seg}
 */
export function segAt(course, x) {
	const g = course.ground;
	let lo = 0;
	let hi = g.length - 1;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (/** @type {Seg} */ (g[mid]).x1 <= x) lo = mid + 1;
		else hi = mid;
	}
	return /** @type {Seg} */ (g[lo]);
}

/**
 * Height of the ground at `x`: Infinity over a pit's mouth (its lips count as
 * ground so a toe-hold landing still lands).
 *
 * @param {Course} course
 * @param {number} x
 */
export function groundAt(course, x) {
	const s = segAt(course, x);
	if (s.pit && x > s.x0 + PIT_LIP && x < s.x1 - PIT_LIP) return Infinity;
	if (s.y0 === s.y1) return s.y0;
	const k = Math.max(0, Math.min(1, (x - s.x0) / (s.x1 - s.x0)));
	return s.y0 + (s.y1 - s.y0) * k;
}

/**
 * The slope under `x`: dy/dx, so positive means downhill to the right.
 *
 * @param {Course} course
 * @param {number} x
 */
export function slopeAt(course, x) {
	const s = segAt(course, x);
	return s.y0 === s.y1 ? 0 : (s.y1 - s.y0) / (s.x1 - s.x0);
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
 * also swallow a runner who falls in; that's checked separately.
 *
 * @param {Obstacle} ob
 * @param {number} t
 * @returns {Box[]}
 */
export function obstacleBoxes(ob, t) {
	switch (ob.kind) {
		case 'spikes':
			return [{ x0: ob.x0 + 4, y0: ob.y - SPIKE_H + 4, x1: ob.x1 - 4, y1: ob.y }];
		case 'fire':
			// Inset from the lips so a bunny standing at the edge is safe.
			return [
				{ x0: ob.x0 + 14, y0: ob.y - flameHeight(ob, t), x1: ob.x1 - 14, y1: ob.y + 60 },
			];
		case 'water':
			return [];
		case 'smasher': {
			const bottom = ob.y - smasherLift(ob, t);
			// Spiky on every side, so the box takes in the side and top spikes
			// (the bottom ones are a little deadlier than drawn — fine).
			return [{ x0: ob.x0 - 4, y0: bottom - SMASHER_BLOCK_H - 5, x1: ob.x1 + 4, y1: bottom }];
		}
	}
}

/**
 * The pit (fire or water) whose open mouth is under `x`, if any.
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
 * obstacle before it ("each loss goes back one obstacle"), on its flat approach.
 *
 * @param {Course} course
 * @param {number} k
 * @returns {{ x: number, y: number }}
 */
export function respawnAt(course, k) {
	if (k <= 0) return { x: START_X, y: groundAt(course, START_X) };
	const ob = /** @type {Obstacle} */ (course.obstacles[k - 1]);
	return { x: ob.x0 - 70, y: ob.y };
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
