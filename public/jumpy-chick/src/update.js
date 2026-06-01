/**
 * Per-frame simulation orchestrator — a 1:1 port of the original `update(dt)`.
 * Clouds always drift; the menu returns right after. In a live, non-respawning
 * frame the chick, enemies, generation, and culling advance (in that order);
 * after a game over the chick keeps falling. Particles and tumbling enemies
 * update every frame regardless of phase.
 */

import { PHASE } from './constants.js';
import { updateDyingEnemies, updateEnemies } from './enemies.js';
import { updateClouds, updateParticles } from './particles.js';
import { updateChick, updateChickDeath } from './physics.js';
import { cullPlatforms, generateAhead } from './platforms.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */

/**
 * @param {State} state
 * @param {number} dt
 * @param {Effects} effects
 */
export function update(state, dt, effects) {
	updateClouds(state, dt);

	if (state.phase !== PHASE.PLAY && state.phase !== PHASE.OVER) return;

	if (state.phase === PHASE.PLAY && !state.respawning) {
		updateChick(state, dt, effects);
		updateEnemies(state, dt, effects);
		generateAhead(state);
		cullPlatforms(state);
	}

	if (state.phase === PHASE.OVER) {
		updateChickDeath(state, dt);
	}

	updateParticles(state, dt);
	updateDyingEnemies(state, dt);
}
