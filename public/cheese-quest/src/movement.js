/**
 * Movement module — slide-based animated stepping. Tile-space logic mutates
 * `state.lobster.tileX/tileY` immediately on a successful step; visualX/Y
 * interpolates to the new position over `slideDurationMs`.
 *
 * Per master spec § Smoothness rules: continuous slides chain immediately on
 * slide-complete (don't wait for the next tick boundary). Continuous slides
 * use linear easing; the FINAL tile in a sequence uses ease-out.
 */

import { checkLobsterEnemyCollision, pickUpRock, tryPickupHeart } from './combat.js';
import { triggerDialogue } from './dialogue.js';
import { refreshActiveEnemies } from './enemies.js';
import {
	cheeseRemainingInLevel,
	collectCheeseAt,
	DIR_VECTOR,
	doorAt,
	doorThroughDir,
	enterRoom,
	isFinishAt,
	isWallAt,
} from './world.js';

/** @typedef {import('./world.js').Direction} Direction */
/** @typedef {import('./world.js').State} State */
/** @typedef {import('./input.js').InputController} InputController */

/** @param {number} t */
function easeOutQuad(t) {
	return 1 - (1 - t) * (1 - t);
}

/**
 * @param {State} state
 * @param {Direction} dir
 * @returns {boolean} `true` if the next step in `dir` would land on an open tile.
 */
function probeOpen(state, dir) {
	const v = DIR_VECTOR[dir];
	return !isWallAt(state, state.lobster.tileX + v.dx, state.lobster.tileY + v.dy);
}

/**
 * Predict whether a slide-completion will chain into another slide. Used at
 * slide-START time to decide between linear (continuous) and ease-out (final).
 *
 * @param {State} state
 * @param {InputController} input
 * @param {number} now
 * @returns {boolean}
 */
export function canChainNextMove(state, input, now) {
	const next = input.getMoveDirection(now);
	if (!next) return false;
	return probeOpen(state, next);
}

/**
 * Attempt to start a slide in `dir`. Updates facing, sets slide state on the
 * lobster, mutates tileX/tileY immediately to the destination tile. Wall hits
 * just update facing (no slide) and return false.
 *
 * Special case: if the lobster is on a door tile and `dir` matches the door's
 * through-direction, fire the room transition immediately instead of trying
 * to slide (the next tile would be off-grid). This is what makes "press the
 * away-from-this-room arrow to exit" work without needing to step off the
 * door first.
 *
 * @param {State} state
 * @param {InputController} input  Used to predict chain-on-complete.
 * @param {Direction} dir
 * @param {number} now
 * @returns {boolean}
 */
export function tryStartMove(state, input, dir, now) {
	const lobster = state.lobster;
	lobster.facing = dir;

	const through = doorThroughDir(state.currentRoom, lobster.tileX, lobster.tileY);
	if (through === dir) {
		const door = doorAt(state.currentRoom, lobster.tileX, lobster.tileY);
		if (door) {
			enterRoom(state, door.destRoomId, door.destX, door.destY);
			refreshActiveEnemies(state);
			state.onSave?.();
			return true;
		}
	}

	const v = DIR_VECTOR[dir];
	const nx = lobster.tileX + v.dx;
	const ny = lobster.tileY + v.dy;
	if (isWallAt(state, nx, ny)) return false;

	lobster.slideFromX = lobster.tileX;
	lobster.slideFromY = lobster.tileY;
	lobster.tileX = nx;
	lobster.tileY = ny;
	lobster.sliding = true;
	lobster.slideStart = now;
	lobster.slideDurationMs = state.tickMs;
	lobster.continuous = canChainNextMove(state, input, now);
	return true;
}

/**
 * Drain any queued single-tile tap-step (from keydown matching facing). Called
 * every render frame so taps feel instant. No-op if mid-slide or queue empty.
 *
 * @param {State} state
 * @param {InputController} input
 * @param {number} now
 * @returns {boolean} `true` if a step was started.
 */
export function consumeTapMove(state, input, now) {
	const queued = input.consumeTapMove();
	if (!queued) return false;
	if (state.lobster.sliding) return false;
	if (now < state.lobster.knockbackUntil) return false; // mid-recoil → ignore input
	// Defensive: only fire if facing still matches (some other key may have
	// rotated us between the keydown and this drain).
	if (state.lobster.facing !== queued) return false;
	return tryStartMove(state, input, queued, now);
}

/**
 * Try to start continuous (held-key) movement. Called on each tick, and again
 * on slide-complete to chain immediately. No-op if mid-slide or no held
 * direction past threshold.
 *
 * @param {State} state
 * @param {InputController} input
 * @param {number} now
 * @returns {boolean}
 */
export function tryStartHeldMove(state, input, now) {
	if (state.lobster.sliding) return false;
	if (now < state.lobster.knockbackUntil) return false;
	const dir = input.getMoveDirection(now);
	if (!dir) return false;
	return tryStartMove(state, input, dir, now);
}

/**
 * Update visual position based on slide progress. On slide-complete, snaps
 * visualX/Y to the destination and (if a held direction qualifies) chains
 * immediately into the next slide — eliminating the inter-tile gap that
 * waiting for the next tick boundary would introduce.
 *
 * @param {State} state
 * @param {InputController} input
 * @param {number} now
 */
export function updateSlide(state, input, now) {
	const lobster = state.lobster;
	if (!lobster.sliding) {
		lobster.visualX = lobster.tileX;
		lobster.visualY = lobster.tileY;
		return;
	}

	const t = Math.min(1, (now - lobster.slideStart) / lobster.slideDurationMs);
	const eased = lobster.continuous ? t : easeOutQuad(t);
	lobster.visualX = lobster.slideFromX + (lobster.tileX - lobster.slideFromX) * eased;
	lobster.visualY = lobster.slideFromY + (lobster.tileY - lobster.slideFromY) * eased;

	if (t >= 1) {
		lobster.sliding = false;
		lobster.visualX = lobster.tileX;
		lobster.visualY = lobster.tileY;

		// Recoil slides skip every post-slide hook below: a knockback target was
		// vetted by applyKnockback (no door, no enemy, no wall), so cheese/heart/
		// rock pickups + auto chain into the held direction would feel wrong here
		// — the lobster is meant to be momentarily stunned, not back to business.
		if (lobster.lastSlideWasKnockback) {
			lobster.lastSlideWasKnockback = false;
			return;
		}

		// Pickup cheese if we landed on a cheese tile. Idempotent.
		if (collectCheeseAt(state, lobster.tileX, lobster.tileY)) {
			state.onSave?.();
			triggerDialogue(state, 'cheese_pickup', now);
		}

		// Rock pickup. No-op if already carrying or no rock here.
		if (pickUpRock(state, lobster.tileX, lobster.tileY)) {
			state.onSave?.();
			triggerDialogue(state, 'first_rock_seen', now);
		}

		// Heart-drop pickup, if any.
		tryPickupHeart(state, lobster.tileX, lobster.tileY);

		// Did we land on an enemy's tile? Take damage.
		checkLobsterEnemyCollision(state, now);

		// Touching the finish flag.
		// - All cheese collected → level transition (fire-and-forget; main.js's
		//   onFlagReached orchestrates the async loadLevel).
		// - Cheese still remaining → dialogue nudge ("you forgot some").
		if (
			isFinishAt(state, lobster.tileX, lobster.tileY) &&
			!state.levelComplete &&
			!state.gameComplete
		) {
			if (cheeseRemainingInLevel(state) === 0) {
				state.onFlagReached?.();
				return;
			}
			triggerDialogue(state, 'flag_incomplete', now);
		}

		// Did we land on a door? If so, transition (unless justTransitioned
		// suppresses the auto-bounce — that flag is set when we landed here
		// VIA a transition).
		const landedDoor = doorAt(state.currentRoom, lobster.tileX, lobster.tileY);
		if (landedDoor && !lobster.justTransitioned) {
			enterRoom(state, landedDoor.destRoomId, landedDoor.destX, landedDoor.destY);
			refreshActiveEnemies(state);
			state.onSave?.();
			// Don't chain a new move from the entry door — give the player a
			// moment standing there to look around.
			return;
		}

		// Stepped off the entry door → suppression done, rearm.
		if (lobster.justTransitioned && !landedDoor) {
			lobster.justTransitioned = false;
		}

		// Chain immediately if a direction is still held — without this we'd
		// wait up to a full tick before the next slide, hitching every tile.
		tryStartHeldMove(state, input, now);
	}
}
