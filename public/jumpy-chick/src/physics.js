/**
 * Chick simulation for a live frame: gravity + flap, the top-of-screen clamp,
 * horizontal drive, camera follow, swept platform-landing detection, island
 * scoring, coyote-time + jump-buffering, body tilt, and the water-fall check.
 * Plus `updateChickDeath` — the post-game-over drop animation.
 *
 * The `chick.launched` flag (set by a side-hit in enemies.js) is honoured here:
 * a launched chick keeps its knockback arc (horizontal drive is skipped) and
 * the collision sweep ignores landings, so it falls into the water. jump() in
 * input.js refuses to act while launched. Keep those three guards in sync.
 */

import { FLAP_FORCE, FLAP_MAX_VY, GRAVITY, JUMP_VEL, MAX_AIR_FLAP } from './constants.js';
import { loseLife } from './lifecycle.js';
import { spawnBubbles } from './particles.js';
import { forwardVel, waterY } from './view.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */

/**
 * Advance the chick one live frame (PLAY, not respawning). Mutates the chick,
 * camera, and platform `scored` flags; pokes `effects.setScore` on each pass
 * and calls `loseLife` if the chick drops into the water.
 *
 * @param {State} state
 * @param {number} dt
 * @param {Effects} effects
 */
export function updateChick(state, dt, effects) {
	const { chick, view } = state;

	// Physics
	chick.vy += GRAVITY * dt;

	// Flap budget: count time spent holding in the air (regardless of whether
	// the flap is actively applying).
	if (state.isHolding && !chick.onGround) {
		state.airFlapTime += dt;
	}

	// Flap: while holding in the air, push upward (capped per air-trip).
	const canFlap =
		state.isHolding &&
		!chick.onGround &&
		!chick.launched &&
		chick.vy > FLAP_MAX_VY &&
		state.airFlapTime < MAX_AIR_FLAP;
	if (canFlap) {
		chick.vy -= FLAP_FORCE * dt;
		chick.flapTime = 0.1;
	}

	// Clamp the chick so it can't fly off the top — keep its feet visible.
	const minY = chick.r + 20;
	if (chick.y < minY) {
		chick.y = minY;
		if (chick.vy < 0) chick.vy = 0;
	}

	// Reset flap budget on ground touch.
	if (chick.onGround) {
		state.airFlapTime = 0;
	}

	// Drive horizontal speed toward the (possibly ramped) forward speed each
	// frame — a launched chick keeps its knockback arc.
	if (!chick.launched) {
		chick.vx = forwardVel(state);
	}

	chick.x += chick.vx * dt;
	chick.y += chick.vy * dt;
	chick.flapTime = Math.max(0, chick.flapTime - dt);
	chick.hitFlash = Math.max(0, chick.hitFlash - dt);

	// Camera follows the chick — keep it at ~35% from the left.
	const targetCam = chick.x - view.w * 0.35;
	state.cameraX += (targetCam - state.cameraX) * Math.min(1, dt * 6);
	if (state.cameraX < 0) state.cameraX = 0;

	// Platform collision — swept top-surface landing. A launched chick skips
	// landing (it's headed for the water). Two ways to land, OR'd together:
	//   (a) forgiving band: feet ended within ~20px of the top while over the
	//       island (magnets near-misses onto the deck — original behaviour).
	//   (b) swept crossing: the feet segment crossed p.top this frame while
	//       overlapping the island at the crossing point (closes the gap where
	//       a fast descent steps diagonally over a tall, narrow island's corner).
	const wasOnGround = chick.onGround;
	chick.onGround = false;
	const prevX = chick.x - chick.vx * dt;
	const prevFeet = chick.y + chick.r - chick.vy * dt;
	const postFeet = chick.y + chick.r;
	for (const p of state.platforms) {
		if (chick.launched || chick.vy < 0 || postFeet < p.top) continue;
		const overTop =
			chick.x + chick.r > p.x &&
			chick.x - chick.r < p.x + p.w &&
			postFeet <= p.top + 20 + chick.vy * dt;
		let crossed = false;
		if (prevFeet <= p.top + 20) {
			const span = postFeet - prevFeet;
			const s = span > 0 ? Math.min(1, Math.max(0, (p.top - prevFeet) / span)) : 0;
			const crossX = prevX + (chick.x - prevX) * s;
			crossed = crossX + chick.r > p.x && crossX - chick.r < p.x + p.w;
		}
		if (overTop || crossed) {
			chick.y = p.top - chick.r;
			chick.vy = 0;
			chick.onGround = true;
			chick.lastSafePlatform = p;
		}
	}

	// Score when the chick passes an island (clears its right edge), even if it
	// flew over without landing.
	for (const p of state.platforms) {
		if (!p.scored && chick.x > p.x + p.w) {
			p.scored = true;
			state.score++;
			effects.setScore(state.score);
			spawnBubbles(state, chick.x, chick.y + chick.r, 4);
		}
	}

	// Coyote time: a brief jump grace period right after leaving the ground.
	if (wasOnGround && !chick.onGround) {
		chick.coyoteTime = 0.15;
	} else {
		chick.coyoteTime = Math.max(0, chick.coyoteTime - dt);
	}

	// Buffered jump: if a tap was queued and we just landed, jump now.
	chick.jumpBuffer = Math.max(0, chick.jumpBuffer - dt);
	if (chick.onGround && chick.jumpBuffer > 0) {
		chick.vy = JUMP_VEL;
		chick.onGround = false;
		chick.jumpBuffer = 0;
		chick.coyoteTime = 0;
		chick.flapTime = 0.3;
	}

	// Tilt the chick based on velocity.
	const targetRot = chick.onGround ? 0 : Math.max(-0.5, Math.min(0.8, chick.vy / 1200));
	chick.rotation += (targetRot - chick.rotation) * Math.min(1, dt * 10);

	// Fell in the water?
	if (chick.y - chick.r > waterY(state) && !state.respawning) {
		loseLife(state, effects);
	}
}

/**
 * Continue the chick's physics during the game-over splash (slower fall).
 *
 * @param {State} state
 * @param {number} dt
 */
export function updateChickDeath(state, dt) {
	const { chick } = state;
	chick.vy += GRAVITY * dt * 0.5;
	chick.y += chick.vy * dt;
	chick.deathTime += dt;
}
