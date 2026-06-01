/**
 * The two timed life-cycle transitions: `loseLife` (puff + splash, then respawn
 * on the last safe island after 600ms) and `gameOver` (final splash, best-score
 * persistence, then reveal the overlay after 700ms). These own the only
 * `setTimeout`s and the only localStorage access (routed through effects) — the
 * rest of the simulation stays pure.
 */

import { PHASE } from './constants.js';
import { spawnFeathers, spawnSplashes } from './particles.js';
import { forwardVel, waterY } from './view.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */

/**
 * Lose a life: animate the loss, then either game over (no lives left) or
 * schedule a respawn on the last safe island after a short delay.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function loseLife(state, effects) {
	const { chick } = state;
	const losingIndex = state.lives - 1;
	state.lives--;
	effects.renderLives(state.lives, losingIndex);
	// Poof of feathers + a splash where the chick fell.
	spawnFeathers(state, chick.x, chick.y, 8);
	spawnSplashes(state, chick.x, waterY(state), 12, {
		vxMag: 350,
		vyMin: -150,
		vyRand: 250,
		sizeMin: 4,
		sizeRand: 5,
	});
	if (state.lives <= 0) {
		gameOver(state, effects);
		return;
	}
	// Respawn on the last safe platform after a short delay.
	state.respawning = true;
	setTimeout(() => {
		const p = chick.lastSafePlatform || state.platforms[0];
		if (!p) {
			state.respawning = false;
			return;
		}
		// Make sure the safe platform is still in the array (it might have been
		// culled if the chick fell forward fast).
		if (!state.platforms.includes(p)) {
			state.platforms.push(p);
			state.platforms.sort((a, b) => a.x - b.x);
		}
		// Clear any enemy on it so the chick doesn't land on top of one.
		p.enemy = null;
		chick.x = p.x + p.w / 2;
		chick.y = p.top - chick.r - 60; // drop in from above
		chick.vx = forwardVel(state);
		chick.vy = 0;
		chick.onGround = false;
		chick.coyoteTime = 0;
		chick.jumpBuffer = 0;
		chick.launched = false;
		state.airFlapTime = 0; // fresh flap budget on respawn
		// Snap camera to the chick so the platform is visible immediately.
		state.cameraX = Math.max(0, chick.x - state.view.w * 0.35);
		state.respawning = false;
	}, 600);
}

/**
 * End the run: final splash + feathers, persist a new best if earned, and
 * reveal the game-over overlay after a beat so the splash is visible.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function gameOver(state, effects) {
	if (state.phase !== PHASE.PLAY) return;
	state.phase = PHASE.OVER;
	const { chick } = state;
	spawnSplashes(state, chick.x, waterY(state), 18, {
		vxMag: 400,
		vyMin: -200,
		vyRand: 300,
		sizeMin: 4,
		sizeRand: 6,
	});
	spawnFeathers(state, chick.x, chick.y, 8);

	// Compare against the persisted best (re-read fresh) rather than the
	// in-memory mirror, so the "New Best!" banner can't false-positive.
	const storedBest = effects.readBest();
	const isNewBest = state.score > storedBest;
	if (isNewBest) {
		state.best = state.score;
		effects.writeBest(state.score);
		effects.setBest(state.score);
	}
	effects.showGameOver(state.score, isNewBest);

	setTimeout(() => {
		effects.revealGameOverOverlay();
	}, 700);
}
