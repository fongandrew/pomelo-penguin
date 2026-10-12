/**
 * Seeded PRNG (mulberry32). The course is a pure function of its seed, so a
 * future multiplayer room only has to share one number for every client to
 * build the same race.
 */

/**
 * @param {number} seed
 * @returns {() => number} Uniform floats in [0, 1).
 */
export function mulberry32(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * @param {() => number} rng
 * @param {number} lo
 * @param {number} hi
 */
export function range(rng, lo, hi) {
	return lo + (hi - lo) * rng();
}

/** @returns {number} A fresh 32-bit seed. */
export function randomSeed() {
	return Math.floor(Math.random() * 0xffffffff) >>> 0;
}
