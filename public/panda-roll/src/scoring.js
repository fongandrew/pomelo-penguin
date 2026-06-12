/**
 * Scoring (spec §4): collectible value × combo multiplier, plus a continuous
 * time bonus (no medal cliffs) and a small air-time bonus.
 *
 *   FinalScore = (CollectibleValue * ComboMultiplier) + TimeBonus + AirBonus
 */

import { SCORE } from './constants.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./course.js').Tier} Tier */

/**
 * Multiplier for the n-th pickup in an unbroken chain.
 *
 * @param {number} chain
 * @returns {number}
 */
export function comboMultiplier(chain) {
	if (chain <= 1) return 1;
	return Math.min(SCORE.comboMax, 1 + SCORE.comboStep * (chain - 1));
}

/**
 * Register a pickup: extends the chain, refreshes the combo window, and banks
 * base value + combo bonus separately so the finish screen can break them out.
 *
 * @param {State} state
 * @param {Tier} tier
 * @returns {{ value: number, chain: number, multiplier: number }}
 */
export function applyPickup(state, tier) {
	const value = SCORE.values[tier];
	state.combo.chain += 1;
	state.combo.timer = SCORE.comboWindow;
	state.combo.multiplier = comboMultiplier(state.combo.chain);
	state.collectBase += value;
	state.comboBonus += value * (state.combo.multiplier - 1);
	return { value, chain: state.combo.chain, multiplier: state.combo.multiplier };
}

/**
 * Count down the combo window; missing it resets the chain.
 *
 * @param {State} state
 * @param {number} dt
 */
export function tickCombo(state, dt) {
	if (state.combo.chain === 0) return;
	state.combo.timer -= dt;
	if (state.combo.timer <= 0) {
		state.combo.chain = 0;
		state.combo.timer = 0;
		state.combo.multiplier = 1;
	}
}

/**
 * Continuous time bonus: `max(0, parTime - actualTime) * timeRate`.
 *
 * @param {number} parTime
 * @param {number} time
 * @returns {number}
 */
export function timeBonus(parTime, time) {
	return Math.round(Math.max(0, parTime - time) * SCORE.timeRate);
}

/**
 * @param {number} airTime
 * @returns {number}
 */
export function airBonus(airTime) {
	return Math.round(airTime * SCORE.airRate);
}

/**
 * Score shown live on the HUD mid-run (collectibles + combo so far).
 *
 * @param {State} state
 * @returns {number}
 */
export function liveScore(state) {
	return Math.round(state.collectBase + state.comboBonus);
}

/**
 * Tally the finished run into the breakdown the results screen shows.
 *
 * @param {State} state
 * @returns {import('./state.js').Result}
 */
export function finalize(state) {
	const collectibles = Math.round(state.collectBase);
	const combo = Math.round(state.comboBonus);
	const time = timeBonus(state.course.parTime, state.clock);
	const air = airBonus(state.airTime);
	return {
		collectibles,
		comboBonus: combo,
		timeBonus: time,
		airBonus: air,
		total: collectibles + combo + time + air,
		time: state.clock,
	};
}
