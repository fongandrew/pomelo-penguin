/**
 * Static data for Find Froggy: the emoji creature pools, per-emoji display
 * scaling, and a couple of platform-specific rendering tweaks. Pure data plus
 * the `sizeFactor` helper that maps a creature definition to its base size
 * multiplier.
 */

/** @typedef {import('./state.js').CreatureDef} CreatureDef */

/** Creatures that live in / on the water. */
export const WATER_ANIMALS = ['🐠', '🐡', '🦀', '🐙', '🐢', '🦆', '🐬', '🦭', '🦩'];

/** Creatures that perch or fly — placed on the open ground or on perches. */
export const AIR_ANIMALS = [
	'🐥',
	'🪿',
	'🐦‍⬛',
	'🕊️',
	'🦢',
	'🦃',
	'🐓',
	'🦚',
	'🦉',
	'🦋',
	'🐝',
	'🐞',
	'🦇',
	'🦅',
	'🦜',
];

/** Ground-dwelling creatures. */
export const LAND_ANIMALS = [
	'🐈',
	'🐕',
	'🐇',
	'🐁',
	'🐖',
	'🐒',
	'🐎',
	'🐄',
	'🐅',
	'🐐',
	'🦌',
	'🐘',
	'🦒',
	'🦘',
	'🦏',
	'🦛',
	'🦓',
	'🦔',
	'🦦',
	'🐿️',
	'🦥',
	'🐍',
	'🦎',
	'🐌',
	'🐛',
];

/** Emojis drawn on a branch / climbing → only ever placed in a tree canopy. */
export const TREE_ONLY = ['🦥', '🦎'];

/**
 * Per-emoji size multiplier so an elephant reads bigger than a ladybug.
 *
 * @type {Record<string, number>}
 */
export const SCALE = {
	'🐈': 0.95,
	'🐕': 1.0,
	'🐇': 0.78,
	'🐁': 0.55,
	'🐖': 1.05,
	'🐒': 0.9,
	'🐎': 1.5,
	'🐄': 1.55,
	'🐅': 1.45,
	'🐐': 1.0,
	'🦌': 1.35,
	'🐘': 2.2,
	'🦒': 2.0,
	'🦘': 1.6,
	'🦏': 1.8,
	'🦛': 1.85,
	'🦓': 1.45,
	'🦔': 0.7,
	'🦦': 0.9,
	'🐿️': 0.6,
	'🦥': 0.95,
	'🐍': 0.9,
	'🦎': 0.7,
	'🐌': 0.55,
	'🐛': 0.5,
	'🐥': 0.6,
	'🪿': 1.0,
	'🐦‍⬛': 0.7,
	'🕊️': 0.72,
	'🦢': 1.2,
	'🦃': 1.1,
	'🐓': 0.95,
	'🦚': 1.25,
	'🦉': 0.95,
	'🦋': 0.6,
	'🐝': 0.5,
	'🐞': 0.45,
	'🦇': 0.75,
	'🦅': 1.05,
	'🦜': 0.85,
	'🐠': 0.65,
	'🐡': 0.65,
	'🦀': 0.72,
	'🐙': 1.05,
	'🐢': 0.92,
	'🦆': 0.8,
	'🐬': 1.3,
	'🦭': 1.2,
	'🦩': 1.45,
};

/** True on Apple platforms, where the system emoji glyphs are padded. */
export const APPLE = /Mac|iPhone|iPad|iPod|Macintosh/i.test(
	(navigator.userAgent || '') + ' ' + (navigator.platform || ''),
);

/** Apple emoji are padded; Noto/Segoe fill the box, so render those smaller. */
export const EMOJI_FILL = APPLE ? 0.96 : 0.8;

/**
 * Percentage nudges to push specific Apple glyphs down onto their shadow.
 *
 * @type {Record<string, number>}
 */
export const FOOT_NUDGE = APPLE ? { '🐘': 6 } : {};

/**
 * How deep each water creature sits, as a fraction of body underwater.
 *
 * @type {Record<string, number>}
 */
export const SUBMERGE = {
	'🐠': 0.5,
	'🐡': 0.42,
	'🦀': 0.32,
	'🐙': 0.26,
	'🐢': 0.34,
	'🦆': 0.3,
	'🐧': 0.26,
	'🐬': 0.42,
	'🦭': 0.4,
	'🦩': 0.3,
};

/**
 * Base size multiplier for a creature definition. Frogs (the targets and their
 * decoys) and penguins are fixed; emoji animals scale per {@link SCALE}.
 *
 * @param {Pick<CreatureDef, 'type' | 'emoji'>} d
 * @returns {number}
 */
export function sizeFactor(d) {
	if (d.type === 'frog') return 0.6;
	if (d.type === 'penguin') return 0.92;
	return (d.emoji && SCALE[d.emoji]) || 0.9;
}
