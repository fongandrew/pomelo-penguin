/**
 * Procedural water bodies — ponds (unions of overlapping circles) and rivers
 * (circles sampled along a smoothed poly-line) — and the spatial queries the
 * rest of the game uses to keep critters on the right terrain: `isWater`,
 * `bodyIndexAt`, `onPad`, and `sampleWater`.
 */

import { clamp, rnd, shuffle } from './util.js';

/** @typedef {import('./state.js').Body} Body */
/** @typedef {import('./state.js').Circle} Circle */
/** @typedef {import('./state.js').Point} Point */
/** @typedef {import('./state.js').State} State */

/**
 * Generate a river centre-line: a vertical or horizontal poly-line that wanders
 * across the world.
 *
 * @param {number} W
 * @param {number} H
 * @returns {{ pts: Point[]; width: number; vertical: boolean }}
 */
function makeRiverPts(W, H) {
	const vertical = Math.random() < 0.5,
		width = rnd(58, 92);
	/** @type {Point[]} */
	const pts = [];
	if (vertical) {
		let x = rnd(W * 0.2, W * 0.8),
			y = -50;
		pts.push([x, y]);
		while (y < H + 50) {
			y += rnd(150, 220);
			x = clamp(x + rnd(-82, 82), 60, W - 60);
			pts.push([x, y]);
		}
	} else {
		let y = rnd(H * 0.2, H * 0.8),
			x = -50;
		pts.push([x, y]);
		while (x < W + 50) {
			x += rnd(170, 240);
			y = clamp(y + rnd(-82, 82), 60, H - 60);
			pts.push([x, y]);
		}
	}
	return { pts, width, vertical };
}

/**
 * Build a river body from a fresh centre-line, materialising its circles.
 *
 * @param {number} W
 * @param {number} H
 * @returns {Body}
 */
function riverBody(W, H) {
	const { pts, width, vertical } = makeRiverPts(W, H);
	/** @type {Circle[]} */
	const circles = [];
	let len = 0;
	for (let i = 0; i < pts.length - 1; i++) {
		const a = /** @type {Point} */ (pts[i]),
			b = /** @type {Point} */ (pts[i + 1]),
			l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
			steps = Math.max(1, Math.round(l / (width * 0.5)));
		len += l;
		for (let s = 0; s <= steps; s++) {
			const t = s / steps;
			circles.push({
				x: a[0] + (b[0] - a[0]) * t,
				y: a[1] + (b[1] - a[1]) * t,
				r: width / 2,
			});
		}
	}
	return {
		kind: 'river',
		pts,
		width,
		vertical,
		circles,
		len,
		cap: clamp(Math.round(len / 150), 2, 9),
		count: 0,
		padCount: 0,
	};
}

/**
 * Build a pond body: a big central circle plus a handful of overlapping lobes.
 *
 * @param {number} W
 * @param {number} H
 * @returns {Body}
 */
function pondBody(W, H) {
	const cx = rnd(W * 0.16, W * 0.84),
		cy = rnd(H * 0.16, H * 0.84),
		R = rnd(78, 140),
		n = 4 + Math.floor(Math.random() * 4);
	/** @type {Circle[]} */
	const circles = [{ x: cx, y: cy, r: R * 0.78 }];
	for (let i = 0; i < n; i++) {
		const an = rnd(0, 6.283),
			dist = rnd(R * 0.2, R * 0.6),
			r = rnd(R * 0.42, R * 0.66);
		circles.push({
			x: clamp(cx + Math.cos(an) * dist, 40, W - 40),
			y: clamp(cy + Math.sin(an) * dist, 40, H - 40),
			r,
		});
	}
	const cap = clamp(Math.round((Math.PI * R * R) / 17000), 1, 5);
	return { kind: 'pond', R, circles, cap, count: 0, padCount: 0 };
}

/**
 * Whether a set of candidate circles overlaps any existing body (plus a gap).
 *
 * @param {Body[]} bodies
 * @param {Circle[]} circles
 * @returns {boolean}
 */
function bodyOverlaps(bodies, circles) {
	const GAP = 60;
	for (const b of bodies)
		for (const c of b.circles)
			for (const nc of circles) {
				if (Math.hypot(c.x - nc.x, c.y - nc.y) < c.r + nc.r + GAP) return true;
			}
	return false;
}

/**
 * Populate `state.bodies` with a couple of ponds and maybe a river, rejecting
 * overlaps.
 *
 * @param {State} state
 * @param {number} W
 * @param {number} H
 */
export function buildWater(state, W, H) {
	const bodies = (state.bodies = /** @type {Body[]} */ ([]));
	const nPonds = 2 + (Math.random() < 0.6 ? 1 : 0);
	let made = 0,
		tries = 0;
	while (made < nPonds && tries < 60) {
		tries++;
		const p = pondBody(W, H);
		if (bodyOverlaps(bodies, p.circles)) continue;
		bodies.push(p);
		made++;
	}
	if (Math.random() < 0.85) {
		for (let t = 0; t < 30; t++) {
			const r = riverBody(W, H);
			if (!bodyOverlaps(bodies, r.circles)) {
				bodies.push(r);
				break;
			}
		}
	}
}

/**
 * Whether `(x, y)` is inside any water body, within margin `m`.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @param {number} m
 * @returns {boolean}
 */
export function isWater(state, x, y, m) {
	for (const b of state.bodies)
		for (const c of b.circles) {
			if (Math.hypot(x - c.x, y - c.y) <= c.r + m) return true;
		}
	return false;
}

/**
 * Index of the body containing (or nearest to) `(x, y)`, or -1 if none.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
export function bodyIndexAt(state, x, y) {
	let best = -1,
		bd = Infinity;
	const bodies = state.bodies;
	for (let i = 0; i < bodies.length; i++) {
		for (const c of /** @type {Body} */ (bodies[i]).circles) {
			const d = Math.hypot(x - c.x, y - c.y);
			if (d <= c.r) return i;
			if (d < bd) {
				bd = d;
				best = i;
			}
		}
	}
	return best;
}

/**
 * Whether `(x, y)` sits on an already-placed lily pad.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export function onPad(state, x, y) {
	for (const p of state.scenePads) {
		if (Math.hypot(x - p.x, y - p.y) < p.r + 8) return true;
	}
	return false;
}

/**
 * Smooth a poly-line into a Catmull-Rom-style cubic-bézier path string.
 *
 * @param {Point[]} pts
 * @returns {string}
 */
export function smoothPath(pts) {
	if (pts.length < 2) return '';
	const p0f = /** @type {Point} */ (pts[0]);
	if (pts.length === 2) {
		const p1f = /** @type {Point} */ (pts[1]);
		return `M ${p0f[0] | 0} ${p0f[1] | 0} L ${p1f[0] | 0} ${p1f[1] | 0}`;
	}
	let d = `M ${p0f[0] | 0} ${p0f[1] | 0}`;
	for (let i = 0; i < pts.length - 1; i++) {
		const p1 = /** @type {Point} */ (pts[i]),
			p0 = /** @type {Point} */ (pts[i - 1] || pts[i]),
			p2 = /** @type {Point} */ (pts[i + 1]),
			p3 = /** @type {Point} */ (pts[i + 2] || p2);
		const c1x = p1[0] + (p2[0] - p0[0]) / 6,
			c1y = p1[1] + (p2[1] - p0[1]) / 6,
			c2x = p2[0] - (p3[0] - p1[0]) / 6,
			c2y = p2[1] - (p3[1] - p1[1]) / 6;
		d += ` C ${c1x | 0} ${c1y | 0} ${c2x | 0} ${c2y | 0} ${p2[0] | 0} ${p2[1] | 0}`;
	}
	return d;
}

/**
 * Sample candidate water points (more densely in ponds), skipping lily pads.
 * Shuffled so callers can pop in random order.
 *
 * @param {State} state
 * @returns {Point[]}
 */
export function sampleWater(state) {
	/** @type {Point[]} */
	const out = [];
	for (const b of state.bodies) {
		const k = b.kind === 'pond' ? 3 : 1;
		for (const c of b.circles) {
			for (let i = 0; i < k; i++) {
				const an = rnd(0, 6.283),
					rr = Math.sqrt(Math.random()) * c.r * 0.66,
					x = c.x + Math.cos(an) * rr,
					y = c.y + Math.sin(an) * rr;
				if (!onPad(state, x, y)) out.push([x, y]);
			}
		}
	}
	return shuffle(out);
}
