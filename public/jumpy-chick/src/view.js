/**
 * View-derived helpers: pure functions of the current screen size and score.
 * Kept in their own leaf module (no runtime imports) so both state.js and
 * platforms.js can use them without forming an import cycle.
 */

import { FORWARD_VEL, WATER_Y_RATIO } from './constants.js';

/** @typedef {import('./state.js').State} State */

/**
 * Water surface y for the current screen height.
 *
 * @param {State} state
 * @returns {number}
 */
export function waterY(state) {
	return state.view.h * WATER_Y_RATIO;
}

/**
 * Forward speed for the current score. Islands 61+ ramp up gradually, reaching
 * 3× the base speed by ~150 islands later; below that it's just the base speed.
 *
 * @param {State} state
 * @returns {number}
 */
export function forwardVel(state) {
	const over = state.score - 60;
	if (over <= 0) return FORWARD_VEL;
	return FORWARD_VEL * (1 + 2 * Math.min(1, over / 150));
}
