/**
 * Pure math/array helpers plus the isometric projection. No DOM, no game
 * state — everything here is unit-testable in isolation.
 */

export const TAU = Math.PI * 2;

/**
 * Random float in [a, b).
 *
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export const rand = (a, b) => a + Math.random() * (b - a);

/**
 * Random integer in [a, b] inclusive.
 *
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export const randi = (a, b) => Math.floor(rand(a, b + 1));

/**
 * Random element of a non-empty array.
 *
 * @template T
 * @param {T[]} arr
 * @returns {T}
 */
export const pick = (arr) => /** @type {T} */ (arr[Math.floor(Math.random() * arr.length)]);

/**
 * @param {number} v
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * @param {number} a
 * @param {number} b
 * @param {number} t
 * @returns {number}
 */
export const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Squared distance between two points (cheap radius checks).
 *
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {number}
 */
export const dist2 = (ax, ay, bx, by) => {
	const dx = bx - ax,
		dy = by - ay;
	return dx * dx + dy * dy;
};

/**
 * In-place Fisher–Yates shuffle; returns the same array for chaining.
 *
 * @template T
 * @param {T[]} arr
 * @returns {T[]}
 */
export function shuffle(arr) {
	for (let i = arr.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		const tmp = /** @type {T} */ (arr[i]);
		arr[i] = /** @type {T} */ (arr[j]);
		arr[j] = tmp;
	}
	return arr;
}

/**
 * Closest point on segment AB to point P, with the parametric position `t`
 * along the segment and the distance `d` from P.
 *
 * @param {number} px
 * @param {number} py
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {{ x: number, y: number, t: number, d: number }}
 */
export function closestOnSeg(px, py, ax, ay, bx, by) {
	const dx = bx - ax,
		dy = by - ay;
	const len2 = dx * dx + dy * dy || 1;
	const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
	const x = ax + dx * t,
		y = ay + dy * t;
	return { x, y, t, d: Math.hypot(px - x, py - y) };
}

/**
 * Trace a rounded-rect path (caller fills/strokes).
 *
 * @param {CanvasRenderingContext2D} c
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
export function roundRect(c, x, y, w, h, r) {
	c.beginPath();
	c.moveTo(x + r, y);
	c.arcTo(x + w, y, x + w, y + h, r);
	c.arcTo(x + w, y + h, x, y + h, r);
	c.arcTo(x, y + h, x, y, r);
	c.arcTo(x, y, x + w, y, r);
	c.closePath();
}

/* Isometric projection: world (x, y) → screen. */

/**
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
export const projX = (x, y) => x - y;

/**
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
export const projY = (x, y) => (x + y) * 0.5;

/**
 * Inverse of the projection: screen delta → world delta.
 *
 * @param {number} sx
 * @param {number} sy
 * @returns {{ x: number, y: number }}
 */
export function unproj(sx, sy) {
	return { x: (sx + 2 * sy) / 2, y: (2 * sy - sx) / 2 };
}
