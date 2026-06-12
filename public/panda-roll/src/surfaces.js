/**
 * Surface materials (spec §3). Authoring a new surface is data, not code:
 * friction scales rolling resistance, grip scales steering authority, maxSpeed
 * scales the soft speed cap, and boostAccel adds forward thrust (designer
 * reward lanes). `color` tints the terrain mesh so surfaces read at speed.
 */

/**
 * @typedef {object} Surface
 * @property {string} id
 * @property {string} name
 * @property {number} frictionMultiplier
 * @property {number} gripMultiplier
 * @property {number} maxSpeedMultiplier
 * @property {number} boostAccel
 * @property {number} color
 */

/**
 * @param {string} id
 * @param {string} name
 * @param {number} frictionMultiplier
 * @param {number} gripMultiplier
 * @param {number} maxSpeedMultiplier
 * @param {number} boostAccel
 * @param {number} color
 * @returns {Surface}
 */
function surface(
	id,
	name,
	frictionMultiplier,
	gripMultiplier,
	maxSpeedMultiplier,
	boostAccel,
	color,
) {
	return { id, name, frictionMultiplier, gripMultiplier, maxSpeedMultiplier, boostAccel, color };
}

const GRASS = surface('grass', 'Grass', 1, 1, 1, 0, 0x67b653);

/** @type {Record<string, Surface>} */
export const SURFACES = {
	grass: GRASS,
	stone: surface('stone', 'Stone path', 0.6, 1, 1.12, 0, 0xb3ada3),
	ice: surface('ice', 'Ice', 0.16, 0.24, 1.5, 0, 0xbfe9f7),
	mud: surface('mud', 'Mud', 3.4, 1.6, 0.55, 0, 0x7a5230),
	gravel: surface('gravel', 'Gravel', 1.8, 1, 0.85, 0, 0x9d917f),
	leaves: surface('leaves', 'Wet leaves', 0.4, 0.45, 1.2, 0, 0xc8842f),
	boost: surface('boost', 'Boost strip', 0.5, 1, 1.6, 22, 0xffd23e),
	water: surface('water', 'Shallow water', 4.6, 1, 0.5, 0, 0x4fa3e0),
};

/**
 * Look up a surface by id, falling back to grass for unknown ids so a typo in
 * course data degrades to the baseline instead of crashing.
 *
 * @param {string} id
 * @returns {Surface}
 */
export function surfaceById(id) {
	return SURFACES[id] ?? GRASS;
}
