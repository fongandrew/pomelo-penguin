/**
 * Contactless pickups: roll or glide through a collectible to bank it.
 * Floating pickups (def.y) sit above resting height and need a jump or glide.
 */

import { PHYS, PICKUP_RADIUS } from './constants.js';
import { applyPickup } from './scoring.js';
import { heightAt } from './terrain.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./course.js').Course} Course */
/** @typedef {import('./course.js').CollectibleDef} CollectibleDef */

/** Resting height of a collectible's centre above the terrain. */
const REST_HEIGHT = 0.9;

/**
 * World-space centre of a collectible. Render and physics share this so what
 * you see is exactly what you can pick up.
 *
 * @param {Course} course
 * @param {CollectibleDef} def
 * @returns {{ x: number, y: number, z: number }}
 */
export function collectibleWorldPos(course, def) {
	return {
		x: def.x,
		y: heightAt(course, def.x, def.z) + REST_HEIGHT + (def.y ?? 0),
		z: def.z,
	};
}

/**
 * Sweep nearby collectibles against the panda and bank any touched.
 *
 * @param {State} state
 */
export function collect(state) {
	const p = state.panda;
	const defs = state.course.collectibles;
	for (let i = 0; i < defs.length; i++) {
		if (state.collected[i]) continue;
		const def = defs[i];
		if (!def) continue;
		const dz = def.z - p.z;
		if (dz < -PICKUP_RADIUS || dz > PICKUP_RADIUS) continue;
		const pos = collectibleWorldPos(state.course, def);
		const d = Math.hypot(pos.x - p.x, pos.y - p.y, pos.z - p.z);
		if (d > PICKUP_RADIUS + PHYS.pandaRadius * 0.25) continue;
		state.collected[i] = true;
		const { value, chain, multiplier } = applyPickup(state, def.tier);
		state.events.push({
			type: 'pickup',
			tier: def.tier,
			value,
			chain,
			multiplier,
			x: pos.x,
			y: pos.y,
			z: pos.z,
		});
	}
}
