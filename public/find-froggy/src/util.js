/**
 * Small RNG and array helpers shared across the game. `rnd`/`pick`/`shuffle`
 * lean on `Math.random` directly — the game is procedural and never needs a
 * seeded sequence.
 */

/**
 * Random float in `[a, b)`.
 *
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * Pick a random element from a non-empty array.
 *
 * @template T
 * @param {T[]} a
 * @returns {T}
 */
export const pick = (a) => /** @type {T} */ (a[Math.floor(Math.random() * a.length)]);

/**
 * Clamp `v` into `[a, b]`.
 *
 * @param {number} v
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * Fisher–Yates shuffle, in place. Returns the same array for chaining.
 *
 * @template T
 * @param {T[]} a
 * @returns {T[]}
 */
export function shuffle(a) {
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		const ai = /** @type {T} */ (a[i]);
		a[i] = /** @type {T} */ (a[j]);
		a[j] = ai;
	}
	return a;
}
