/**
 * Per-frame simulation: advance the song clock, retire leaves that drift past
 * uneaten (a soft miss — breaks the streak, saddens Bronty, never ends the run),
 * and flip to the results screen once the last leaf has passed plus the tail.
 * Pure aside from the injected `effects`/`audio`; Bronty's easing/animation is
 * resolved at draw time from the same clock.
 */

import { MODE, PHASE, SAD_DURATION, TURN_EASE, TURN_END_DELAY } from './constants.js';
import { hitWindowSec } from './scoring.js';
import { songEndTime } from './state.js';
import { scrollSpeed } from './view.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */

/**
 * Advance the simulation by `dt` seconds. The clock also ticks in PRACTICE so
 * the staff markers fade, but only PLAY runs gameplay. Turn mode has no time
 * pressure (no scrolling, no misses); time mode scrolls and retires passed notes.
 *
 * @param {State} state
 * @param {number} dt Seconds since the last tick.
 * @param {Effects} effects
 */
export function update(state, dt, effects) {
	if (state.phase !== PHASE.PLAY && state.phase !== PHASE.PRACTICE) return;

	state.clock += dt;
	if (state.phase !== PHASE.PLAY) return;

	if (state.mode === MODE.TURN) {
		updateTurn(state, dt, effects);
		return;
	}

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
 * Turn-mode tick: ease the cursor toward the current note (so eaten notes slide
 * away and the next slides up to the line) and, once every note has been eaten,
 * pause briefly before the results screen. No misses — the note waits forever.
 *
 * @param {State} state
 * @param {number} dt
 * @param {Effects} effects
 */
function updateTurn(state, dt, effects) {
	// Freeze the queue while Bronty chomps; once he begins retracting, the eaten
	// note has cleared and the next can slide up to the line.
	if (state.clock >= state.turnHoldUntil) {
		const ease = Math.min(1, dt * TURN_EASE);
		state.turnScroll += (state.currentIndex - state.turnScroll) * ease;
	}

	if (state.currentIndex >= state.leaves.length) {
		if (state.turnEndAt === 0) {
			state.turnEndAt = state.clock + TURN_END_DELAY;
		} else if (state.clock > state.turnEndAt) {
			endSong(state, effects);
		}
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
	effects.setBackVisible(false);
	const stored = effects.readBest(state.levelId);
	const isNewBest = state.bestStreak > stored;
	if (isNewBest) effects.writeBest(state.levelId, state.bestStreak);

	effects.showResults({
		score: state.score,
		bestStreak: state.bestStreak,
		total: state.leaves.length,
		isNewBest,
	});
}
