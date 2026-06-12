/**
 * Per-tick orchestration: physics → pickups → combo clock → finish check.
 * No-ops outside the playing phase, which is what freezes sim + timer while
 * paused (spec §7).
 */

import { collect } from './collectibles.js';
import { stepPanda } from './physics.js';
import { finalize, tickCombo } from './scoring.js';

/** @typedef {import('./state.js').State} State */

/**
 * @param {State} state
 * @param {number} dt
 */
export function update(state, dt) {
	if (state.phase !== 'playing') return;
	state.clock += dt;
	stepPanda(state, dt);
	collect(state);
	tickCombo(state, dt);
	if (state.panda.z >= state.course.finishZ && !state.result) {
		state.result = finalize(state);
		state.phase = 'finished';
		state.events.push({ type: 'finish' });
	}
}
