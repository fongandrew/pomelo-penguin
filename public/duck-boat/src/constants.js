/**
 * Static data tables and world-scale constants. Pure data — no DOM, no state.
 */

/** Node grid spacing in world units. */
export const G = 150;

/** Canal half-width in world units. */
export const CANAL_HW = 26;

/** Corner minimap width in CSS px (an upper bound — it shrinks on narrow viewports). */
export const MINI = 118;

/**
 * @typedef {'dog' | 'cat' | 'rabbit' | 'bear' | 'frog' | 'turtle' | 'mouse' | 'fox' | 'koala'
 * 	| 'pig' | 'cow' | 'chick' | 'owl' | 'badger' | 'squirrel' | 'hedgehog'} Species
 */

/**
 * A canal-side resident: each critter sends one kind of themed parcel, so
 * every job reads as a tiny story ("Dog sends a 🦴 to Cat").
 *
 * @typedef {object} Animal
 * @property {Species} id
 * @property {string} name
 * @property {string} sends Parcel emoji this critter mails out.
 */

/** @type {Animal[]} */
export const ANIMALS = [
	{ id: 'dog', name: 'Dog', sends: '🦴' },
	{ id: 'cat', name: 'Cat', sends: '🧶' },
	{ id: 'rabbit', name: 'Rabbit', sends: '🥕' },
	{ id: 'bear', name: 'Bear', sends: '🍯' },
	{ id: 'frog', name: 'Frog', sends: '🪰' },
	{ id: 'turtle', name: 'Turtle', sends: '🌿' },
	{ id: 'mouse', name: 'Mouse', sends: '🧀' },
	{ id: 'fox', name: 'Fox', sends: '🍇' },
	{ id: 'koala', name: 'Koala', sends: '🍃' },
	{ id: 'pig', name: 'Pig', sends: '🌽' },
	{ id: 'cow', name: 'Cow', sends: '🥛' },
	{ id: 'chick', name: 'Chick', sends: '🌻' },
	{ id: 'owl', name: 'Owl', sends: '📖' },
	{ id: 'badger', name: 'Badger', sends: '🍄' },
	{ id: 'squirrel', name: 'Squirrel', sends: '🌰' },
	{ id: 'hedgehog', name: 'Hedgehog', sends: '🍎' },
];

/** @typedef {'small' | 'medium' | 'large'} MapSize */

/**
 * Map-size tuning. `cols`/`rows` are indexed by `min(shift - 1, 2)` so early
 * shifts start a touch smaller. `baseJobs` is the parcel cap before the
 * per-shift bonus.
 *
 * @typedef {object} SizeSpec
 * @property {[number, number, number]} cols
 * @property {[number, number, number]} rows
 * @property {number} docks
 * @property {number} loops Number of one-way current rings to carve.
 * @property {number} baseJobs
 */

/** @type {Record<MapSize, SizeSpec>} */
export const SIZES = {
	small: { cols: [5, 5, 6], rows: [4, 4, 5], docks: 7, loops: 1, baseJobs: 6 },
	medium: { cols: [7, 7, 8], rows: [5, 6, 6], docks: 11, loops: 2, baseJobs: 8 },
	large: { cols: [10, 11, 12], rows: [7, 8, 9], docks: 16, loops: 2, baseJobs: 12 },
};

/**
 * Distinct hues so a sender and its receiver can be matched by color on the
 * planning map without drawing lines between every pair.
 */
export const PAIR_COLORS = [
	'#e8632f',
	'#3b8fd6',
	'#8b5cc8',
	'#d94f8a',
	'#2ca089',
	'#e0a41a',
	'#5a9e2f',
	'#c0392b',
	'#1f9bb5',
	'#b5731f',
	'#7a54d0',
	'#d13f6a',
	'#4a8f4a',
	'#c98a2b',
	'#2f7fc0',
	'#a8484f',
];

/** Dock hut wall tints, cycled by dock id. */
export const HUT_TINTS = ['#e8a87c', '#d98c8c', '#9fb8d1', '#e6c98a', '#c8b6e2', '#a9cf8f'];
