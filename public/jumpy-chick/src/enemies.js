/**
 * Enemy behaviour and the chick↔enemy interaction. `updateEnemies` walks crabs,
 * turns cats toward the chick, and resolves contact: a falling chick that lands
 * on top stomps the enemy (Mario-style bounce, enemy detaches and tumbles),
 * otherwise it's a side hit that knocks the chick backwards into the water
 * (`launched`). `updateDyingEnemies` arcs the detached enemies into the sea.
 */

import { GRAVITY } from './constants.js';
import { spawnFeathers, spawnSplashes } from './particles.js';
import { waterY } from './view.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').DyingEnemy} DyingEnemy */
/** @typedef {import('./ui.js').Effects} Effects */

/**
 * Advance every platform-bound enemy and resolve contact with the chick.
 *
 * @param {State} state
 * @param {number} dt
 * @param {Effects} effects Plays the cat-stomp sound on a successful cat stomp.
 */
export function updateEnemies(state, dt, effects) {
	const { chick, rng } = state;
	for (const p of state.platforms) {
		if (!p.enemy) continue;
		const e = p.enemy;
		e.anim += dt;
		if (e.type === 'crab') {
			e.x += e.vx * dt;
			if (e.x < e.minX) {
				e.x = e.minX;
				e.vx = Math.abs(e.vx);
			}
			if (e.x > e.maxX) {
				e.x = e.maxX;
				e.vx = -Math.abs(e.vx);
			}
		} else if (e.type === 'cat') {
			e.tailWag = (e.tailWag ?? 0) + dt;
			// Cat slowly turns toward the chick if nearby (visual via vx sign).
			if (Math.abs(chick.x - e.x) < 200) {
				e.vx = chick.x < e.x ? -1 : 1;
			}
		}

		// Collision: simple AABB-ish check, chick treated as a circle.
		if (!state.respawning && !chick.launched) {
			const dx = Math.abs(chick.x - e.x);
			const dy = Math.abs(chick.y - (e.y - e.h / 2));
			if (dx < e.w / 2 + chick.r * 0.6 && dy < e.h / 2 + chick.r * 0.6) {
				// Landed on top (falling, chick above the enemy centre)? Stomp.
				if (chick.vy > 0 && chick.y < e.y - e.h / 2) {
					// Cornpuff bonks a cat — give it a random meow/yowl.
					if (e.type === 'cat') effects.playCatStomp();
					chick.vy = -650; // bounce up — no life lost
					state.airFlapTime = 0; // refresh the flap budget as a reward
					// Detach the enemy and send it tumbling away from the chick.
					const dying = /** @type {DyingEnemy} */ ({
						...e,
						vy: -700,
						vx: (chick.x < e.x ? 1 : -1) * (60 + rng() * 90),
						rot: 0,
						vrot: (rng() - 0.5) * 8,
						splashed: false,
					});
					state.dyingEnemies.push(dying);
					// Remove the enemy so the bounce doesn't re-trigger it.
					p.enemy = null;
				} else {
					// Side hit — knock the chick backwards off the platform. It
					// arcs into the water (launched => ignores platforms) and
					// loses a life on splashdown.
					chick.vx = -160;
					chick.vy = -340;
					chick.launched = true;
					// Impact feedback: flash red and puff feathers right away so
					// the hit reads even before the splashdown.
					chick.hitFlash = 0.5;
					spawnFeathers(state, chick.x, chick.y, 6);
				}
			}
		}
	}
}

/**
 * Stomped enemies tumble up, arc over, then splash into the water and fade.
 *
 * @param {State} state
 * @param {number} dt
 */
export function updateDyingEnemies(state, dt) {
	const wy = waterY(state);
	for (const e of state.dyingEnemies) {
		e.vy += GRAVITY * dt;
		e.x += e.vx * dt;
		e.y += e.vy * dt;
		e.rot += e.vrot * dt;
		e.anim += dt;
		if (!e.splashed && e.y >= wy) {
			e.splashed = true;
			spawnSplashes(state, e.x, wy, 10, {
				vxMag: 300,
				vyMin: -120,
				vyRand: 200,
				sizeMin: 4,
				sizeRand: 5,
			});
		}
	}
	state.dyingEnemies = state.dyingEnemies.filter((e) => e.y < wy + 80);
}
