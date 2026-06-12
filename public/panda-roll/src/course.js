/**
 * Course data for "Bamboo Hill" — the v1 course. Everything here is plain
 * data (spec §10: data-driven authoring): terrain features, surface zones,
 * collectibles, obstacles and bounce pads. No physics code lives here.
 *
 * Layout, top to bottom (z increases downhill):
 *   0–40    start plateau, intro fruit line
 *   40–120  open slope with a fast stone path down the middle
 *   120–180 first ramp (air coins) with a mushroom-pad alternative
 *   180–300 THE FORK: icy coin line (left) vs collectible-dense grass (right)
 *   300–340 merge — gravel centre, wet leaves outside
 *   340–400 pit field: ditches to jump, logs to hop, trees to thread
 *   400–470 big ramp; glide to the floating red envelope
 *   470–560 water brake into a tree slalom, boost lane on the outside
 *   560–612 boost-strip run-in to the finish gate
 */

/**
 * @typedef {{ type: 'bump', x: number, z: number, rx: number, rz: number, h: number }} BumpFeature
 * @typedef {{ type: 'ramp', x: number, z: number, w: number, len: number, h: number }} RampFeature
 * @typedef {{ type: 'ridge', x: number, z0: number, z1: number, w: number, h: number }} RidgeFeature
 * @typedef {BumpFeature | RampFeature | RidgeFeature} Feature
 *
 * @typedef {object} Zone
 * @property {number} x0
 * @property {number} x1
 * @property {number} z0
 * @property {number} z1
 * @property {string} surface
 *
 * @typedef {'fruit' | 'food' | 'coin' | 'envelope'} Tier
 *
 * @typedef {object} CollectibleDef
 * @property {Tier} tier
 * @property {number} x
 * @property {number} z
 * @property {number} [y]  Height above resting height — floating pickups for jumps/glides.
 *
 * @typedef {object} Obstacle
 * @property {'rock' | 'log' | 'tree'} type
 * @property {number} x
 * @property {number} z
 * @property {number} r    Collision thickness (radius).
 * @property {number} h    Height — jump clearance over the obstacle.
 * @property {number} [len]  Logs: length across x; collision becomes a capsule.
 *
 * @typedef {object} Pad
 * @property {number} x
 * @property {number} z
 * @property {number} r
 * @property {number} strength  Upward launch speed.
 *
 * @typedef {object} Course
 * @property {string} name
 * @property {number} length
 * @property {number} width
 * @property {number} drop      Total height lost over `length`.
 * @property {number} valley    Edge curl factor (see terrain.js).
 * @property {{ amp: number, len: number, phase: number }[]} waves
 * @property {Feature[]} features
 * @property {Zone[]} zones
 * @property {CollectibleDef[]} collectibles
 * @property {Obstacle[]} obstacles
 * @property {Pad[]} pads
 * @property {number} startZ
 * @property {number} finishZ
 * @property {number} parTime
 */

/**
 * A line of collectibles from (x0, z0) to (x1, z1).
 *
 * @param {Tier} tier
 * @param {number} x0
 * @param {number} z0
 * @param {number} x1
 * @param {number} z1
 * @param {number} n
 * @param {number} [y]
 * @returns {CollectibleDef[]}
 */
function line(tier, x0, z0, x1, z1, n, y) {
	/** @type {CollectibleDef[]} */
	const out = [];
	for (let i = 0; i < n; i++) {
		const t = n === 1 ? 0 : i / (n - 1);
		/** @type {CollectibleDef} */
		const c = { tier, x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t };
		if (y !== undefined) c.y = y;
		out.push(c);
	}
	return out;
}

/**
 * A sine-weave of collectibles along z — draws an S-line to steer through.
 *
 * @param {Tier} tier
 * @param {number} cx
 * @param {number} ampX
 * @param {number} z0
 * @param {number} z1
 * @param {number} n
 * @returns {CollectibleDef[]}
 */
function weave(tier, cx, ampX, z0, z1, n) {
	/** @type {CollectibleDef[]} */
	const out = [];
	for (let i = 0; i < n; i++) {
		const t = i / (n - 1);
		out.push({ tier, x: cx + ampX * Math.sin(t * Math.PI * 3), z: z0 + (z1 - z0) * t });
	}
	return out;
}

/** @returns {Course} */
export function buildCourse() {
	/** @type {CollectibleDef[]} */
	const collectibles = [
		// Start plateau — a friendly fruit line straight down the middle.
		...line('fruit', 0, 14, 0, 30, 5),
		// Open slope — weave across the stone path, food payoff at the bottom.
		...weave('fruit', 0, 6, 44, 112, 12),
		{ tier: 'food', x: 0, z: 116 },
		// Ramp approach + air coins off the lip (cliff at z≈146).
		...line('fruit', 0, 122, 0, 142, 4),
		{ tier: 'coin', x: 0, z: 152, y: 2.5 },
		{ tier: 'coin', x: 0, z: 158, y: 2 },
		{ tier: 'food', x: 0, z: 166, y: 1 },
		// Mushroom-pad alternative on the left.
		...line('fruit', -9, 120, -9, 136, 4),
		{ tier: 'coin', x: -9, z: 134, y: 3 },
		// THE FORK — left: sparse, icy, golden. right: dense, grassy, safe-ish.
		{ tier: 'coin', x: -7, z: 210 },
		{ tier: 'coin', x: -7, z: 232 },
		{ tier: 'coin', x: -6, z: 252 },
		{ tier: 'envelope', x: -7, z: 274 },
		...weave('fruit', 7, 3.5, 195, 285, 14),
		{ tier: 'food', x: 7, z: 240 },
		{ tier: 'food', x: 5, z: 266 },
		// Merge — chevron across the gravel.
		...line('fruit', -4, 316, 4, 324, 5),
		// Pit field — fruit draws the safe thread between the ditches.
		...line('fruit', 0, 344, -1, 360, 4),
		{ tier: 'coin', x: -1, z: 352, y: 2.5 }, // above the log: jump reward
		...line('fruit', -1, 364, 1, 392, 5),
		{ tier: 'food', x: 8, z: 386 },
		// Big ramp — envelope floats high off the lip (glide to snatch it).
		...line('fruit', 3, 404, 3, 428, 5),
		{ tier: 'envelope', x: 3, z: 448, y: 6 },
		{ tier: 'coin', x: 3, z: 442, y: 4 },
		{ tier: 'coin', x: 3, z: 454, y: 3 },
		{ tier: 'food', x: 3, z: 462, y: 1.5 },
		// Pad chain on the left.
		{ tier: 'coin', x: -8, z: 441, y: 3.5 },
		{ tier: 'coin', x: -8, z: 463, y: 3.5 },
		// Slalom — fruit marks the gates, food on the risky boost lane.
		...line('fruit', -3, 492, -3, 500, 3),
		...line('fruit', 3, 510, 3, 518, 3),
		{ tier: 'food', x: 10, z: 500 },
		{ tier: 'food', x: 10, z: 520 },
		// Finish run — chevrons over the boost strip.
		...line('fruit', -3, 570, 3, 578, 5),
		...line('fruit', 3, 586, -3, 594, 5),
		{ tier: 'food', x: 0, z: 602 },
	];

	return {
		name: 'Bamboo Hill',
		length: 640,
		width: 26,
		drop: 96,
		valley: 0.12,
		waves: [
			{ amp: 1.6, len: 90, phase: 0 },
			{ amp: 0.7, len: 37, phase: 1.3 },
		],
		features: [
			{ type: 'ramp', x: 0, z: 130, w: 8, len: 16, h: 5 },
			{ type: 'ridge', x: 0, z0: 185, z1: 295, w: 2.5, h: 3.5 },
			// Pit field ditches — genuinely sticky; jump them or walk out.
			{ type: 'bump', x: -5, z: 358, rx: 3.5, rz: 3.5, h: -3 },
			{ type: 'bump', x: 4, z: 382, rx: 4, rz: 3.5, h: -3.2 },
			{ type: 'ramp', x: 3, z: 415, w: 9, len: 18, h: 7 },
			// Gentle bank pushing into the slalom.
			{ type: 'bump', x: -11, z: 505, rx: 4, rz: 28, h: 2 },
		],
		zones: [
			{ x0: -3, x1: 3, z0: 40, z1: 118, surface: 'stone' },
			// Fork: ice on the left lane, mud trap inside the right lane.
			{ x0: -12.5, x1: -2.5, z0: 190, z1: 290, surface: 'ice' },
			{ x0: 4, x1: 9, z0: 212, z1: 224, surface: 'mud' },
			// Merge: gravel centre, wet leaves on the shoulders.
			{ x0: -5, x1: 5, z0: 300, z1: 332, surface: 'gravel' },
			{ x0: -13, x1: -6, z0: 300, z1: 332, surface: 'leaves' },
			{ x0: 6, x1: 13, z0: 300, z1: 332, surface: 'leaves' },
			// Water brake ahead of the slalom, boost lane outside it.
			{ x0: -13, x1: 13, z0: 470, z1: 478, surface: 'water' },
			{ x0: 8, x1: 12.5, z0: 485, z1: 530, surface: 'boost' },
			{ x0: -12.5, x1: -8, z0: 485, z1: 530, surface: 'leaves' },
			// Finish straight.
			{ x0: -3, x1: 3, z0: 564, z1: 600, surface: 'boost' },
		],
		collectibles,
		obstacles: [
			{ type: 'rock', x: -6, z: 70, r: 1.1, h: 1.4 },
			{ type: 'rock', x: 6, z: 95, r: 1.2, h: 1.5 },
			// Fork entries — price of admission on each lane.
			{ type: 'rock', x: -4.5, z: 196, r: 1, h: 1.3 },
			{ type: 'rock', x: -9.5, z: 236, r: 1.1, h: 1.4 },
			{ type: 'rock', x: 10.5, z: 222, r: 1, h: 1.3 },
			// Pit field — a log to hop and trees pinching the line.
			{ type: 'log', x: -1, z: 352, r: 0.55, h: 1.1, len: 6 },
			{ type: 'tree', x: -9, z: 370, r: 0.7, h: 6 },
			{ type: 'tree', x: 9, z: 366, r: 0.7, h: 6 },
			// Slalom.
			{ type: 'tree', x: 0, z: 488, r: 0.7, h: 6 },
			{ type: 'tree', x: -5, z: 505, r: 0.7, h: 6 },
			{ type: 'tree', x: 5, z: 522, r: 0.7, h: 6 },
		],
		pads: [
			{ x: -9, z: 142, r: 2.2, strength: 14 },
			{ x: -8, z: 432, r: 2.2, strength: 15 },
			{ x: -8, z: 454, r: 2.2, strength: 15 },
		],
		startZ: 6,
		finishZ: 612,
		parTime: 55,
	};
}
