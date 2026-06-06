/**
 * Per-frame simulation: advance the song clock, retire leaves that drift past
 * uneaten (a soft miss — breaks the streak, saddens Bronty, never ends the run),
 * and flip to the results screen once the last leaf has passed plus the tail.
 * Pure aside from the injected `effects`/`audio`; Bronty's easing/animation is
 * resolved at draw time from the same clock.
 */

import { PHASE, SAD_DURATION } from './constants.js';
import { nextLevelId } from './levels.js';
import { hitWindowSec } from './scoring.js';
import { songEndTime } from './state.js';
import { scrollSpeed } from './view.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */

/**
 * Advance the simulation by `dt` seconds. The clock also ticks in PRACTICE so
 * the staff markers fade, but only PLAY runs the leaf/scoring/end logic.
 *
 * @param {State} state
 * @param {number} dt Seconds since the last tick.
 * @param {Effects} effects
 */
export function update(state, dt, effects) {
	if (state.phase !== PHASE.PLAY && state.phase !== PHASE.PRACTICE) return;

	state.clock += dt;
	if (state.phase !== PHASE.PLAY) return;

	const speed = scrollSpeed(state.view, state.layout, state.travelSec);
	const window = hitWindowSec(state.layout, speed);

	for (const leaf of state.leaves) {
		if (leaf.state !== 'pending') continue;
		// The leaf's center has drifted left of the crossing window → missed.
		if (state.clock - leaf.tAtLine > window) {
			leaf.state = 'missed';
			leaf.missT = state.clock;
			state.streak = 0;
			state.bronty.sadUntil = state.clock + SAD_DURATION;
			effects.setStreak(0);
		}
	}

	if (state.clock > songEndTime(state)) {
		endSong(state, effects);
	}
}

/**
 * Finish the song: flip to OVER and show the celebration/results screen.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function endSong(state, effects) {
	state.phase = PHASE.OVER;
	const stored = effects.readBest(state.levelId);
	const isNewBest = state.bestStreak > stored;
	if (isNewBest) effects.writeBest(state.levelId, state.bestStreak);

	// No fail state — finishing the song clears it, which unlocks the next level.
	const next = nextLevelId(state.levelId);
	const unlockedNext = next !== null && next > effects.readUnlocked();
	if (next !== null && unlockedNext) effects.writeUnlocked(next);

	effects.showResults({
		score: state.score,
		bestStreak: state.bestStreak,
		total: state.leaves.length,
		isNewBest,
		unlockedNext,
	});
}
