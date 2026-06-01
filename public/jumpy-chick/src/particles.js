/**
 * Cosmetic particles: cloud drift, plus the spawn + per-frame update of bubbles,
 * splashes, and feathers. Cloud seeding lives in state.js (`initClouds`) since
 * it's part of a reset; everything else here is driven by gameplay events.
 */

import { GRAVITY } from './constants.js';

/** @typedef {import('./state.js').State} State */

/**
 * Splash burst tuning. `vy` is `vyMin - rng*vyRand` (upward), `size` is
 * `sizeMin + rng*sizeRand`.
 *
 * @typedef {object} SplashOpts
 * @property {number} vxMag
 * @property {number} vyMin
 * @property {number} vyRand
 * @property {number} sizeMin
 * @property {number} sizeRand
 */

/**
 * Drift the background clouds left, wrapping them off-screen to the right.
 * Runs in every phase (including the static menu).
 *
 * @param {State} state
 * @param {number} dt
 */
export function updateClouds(state, dt) {
	for (const c of state.clouds) {
		c.x -= c.speed * dt * 0.3;
		if (c.x < -150) c.x = state.view.w + state.rng() * 200;
	}
}

/**
 * Poof of feathers — used on every collision/death and the final game over.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @param {number} count
 */
export function spawnFeathers(state, x, y, count) {
	for (let i = 0; i < count; i++) {
		state.feathers.push({
			x,
			y,
			vx: (state.rng() - 0.5) * 200,
			vy: -100 - state.rng() * 150,
			rot: state.rng() * Math.PI * 2,
			vrot: (state.rng() - 0.5) * 6,
			life: 1.5,
		});
	}
}

/**
 * Little celebration bubbles when the chick clears an island.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @param {number} count
 */
export function spawnBubbles(state, x, y, count) {
	for (let i = 0; i < count; i++) {
		state.bubbles.push({
			x: x + (state.rng() - 0.5) * 30,
			y,
			vy: -40 - state.rng() * 30,
			life: 1,
			r: 3 + state.rng() * 4,
		});
	}
}

/**
 * Water-splash burst at (x, y).
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @param {number} count
 * @param {SplashOpts} opts
 */
export function spawnSplashes(state, x, y, count, opts) {
	for (let i = 0; i < count; i++) {
		state.splashes.push({
			x,
			y,
			vx: (state.rng() - 0.5) * opts.vxMag,
			vy: opts.vyMin - state.rng() * opts.vyRand,
			life: 1,
			size: opts.sizeMin + state.rng() * opts.sizeRand,
		});
	}
}

/**
 * Advance and cull bubbles, splashes, and feathers. (Stomped enemies tumble in
 * enemies.js, after this, so their fresh splashes land next frame — matching
 * the original update order.)
 *
 * @param {State} state
 * @param {number} dt
 */
export function updateParticles(state, dt) {
	for (const b of state.bubbles) {
		b.y += b.vy * dt;
		b.life -= dt;
	}
	state.bubbles = state.bubbles.filter((b) => b.life > 0);

	for (const s of state.splashes) {
		s.vy += GRAVITY * dt * 0.6;
		s.x += s.vx * dt;
		s.y += s.vy * dt;
		s.life -= dt * 0.8;
	}
	state.splashes = state.splashes.filter((s) => s.life > 0);

	for (const f of state.feathers) {
		f.vy += GRAVITY * dt * 0.3;
		f.vx *= 0.98;
		f.x += f.vx * dt;
		f.y += f.vy * dt;
		f.rot += f.vrot * dt;
		f.life -= dt * 0.5;
	}
	state.feathers = state.feathers.filter((f) => f.life > 0);
}
