/**
 * Central game state: every typedef, the state factory, and the two reset paths
 * (`resetGame` / `startGame`). The `State` object is a plain data bag threaded
 * as the first argument through every subsystem — there is no module-level
 * mutable game state anywhere. DOM/localStorage side effects are kept out: the
 * reset paths take an `Effects` object (see ui.js) for the few UI pokes they
 * need. The view-derived helpers `waterY`/`forwardVel` live in view.js (a leaf
 * module) so platforms.js can share them without an import cycle.
 */

import { MAX_LIVES, PHASE } from './constants.js';
import { makePlatform } from './platforms.js';
import { forwardVel } from './view.js';

/** @typedef {import('./ui.js').Effects} Effects */

/** @typedef {0 | 1 | 2} Phase */

/**
 * Screen dimensions in CSS pixels, mutated in place by the resize handler so
 * the same reference stays threaded through update + draw.
 *
 * @typedef {object} View
 * @property {number} w
 * @property {number} h
 * @property {number} dpr Device pixel ratio, capped at 2.
 */

/**
 * @typedef {object} Chick
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} r
 * @property {boolean} onGround
 * @property {number} rotation
 * @property {number} flapTime
 * @property {number} deathTime
 * @property {number} coyoteTime Grace window to still jump after leaving a platform.
 * @property {number} jumpBuffer Queued jump if tapped just before landing.
 * @property {Platform | null} lastSafePlatform Most recent platform landed on, for respawn.
 * @property {boolean} launched Knocked into the water by a side hit — arcs and ignores platforms.
 * @property {number} hitFlash Brief damage-blink timer after an enemy impact.
 */

/**
 * @typedef {object} Enemy
 * @property {'crab' | 'cat'} type
 * @property {number} x
 * @property {number} y Platform top the enemy stands on.
 * @property {number} w
 * @property {number} h
 * @property {number} vx
 * @property {number} minX
 * @property {number} maxX
 * @property {number} anim
 * @property {number} [tailWag] Cats only — tail-wag phase.
 */

/**
 * @typedef {object} Platform
 * @property {number} x
 * @property {number} top
 * @property {number} w
 * @property {boolean} scored
 * @property {number} index
 * @property {Enemy | null} enemy
 */

/**
 * A stomped enemy, detached from its platform and tumbling into the water.
 *
 * @typedef {Enemy & { vy: number, rot: number, vrot: number, splashed: boolean }} DyingEnemy
 */

/** @typedef {{ x: number, y: number, scale: number, speed: number }} Cloud */
/** @typedef {{ x: number, y: number, vy: number, life: number, r: number }} Bubble */
/** @typedef {{ x: number, y: number, vx: number, vy: number, life: number, size: number }} Splash */
/** @typedef {{ x: number, y: number, vx: number, vy: number, rot: number, vrot: number, life: number }} Feather */

/**
 * @typedef {object} State
 * @property {View} view
 * @property {Phase} phase
 * @property {number} score
 * @property {number} lives
 * @property {number} best In-memory mirror of the persisted best (authoritative read is via effects).
 * @property {boolean} isHolding Whether a tap/key is currently held (drives the flap).
 * @property {number} airFlapTime Seconds spent holding in the air since last ground touch.
 * @property {boolean} respawning True during the post-death respawn delay.
 * @property {boolean} paused Test/e2e hook — freezes simulation while draw continues.
 * @property {Chick} chick
 * @property {Platform[]} platforms
 * @property {number} cameraX
 * @property {number} nextPlatformX
 * @property {number} nextPlatformIndex
 * @property {boolean[]} recentEnemyFlags Trailing has-enemy flags, for the spacing cap.
 * @property {Bubble[]} bubbles
 * @property {Splash[]} splashes
 * @property {Cloud[]} clouds
 * @property {Feather[]} feathers
 * @property {DyingEnemy[]} dyingEnemies
 * @property {() => number} rng Hookable RNG (default Math.random) for deterministic tests.
 */

/**
 * Build a fresh state with empty collections and a zeroed view. The view must
 * be populated by the resize handler, and `resetGame` must be called, before
 * the first frame (both read `view.h`). See main.js for the boot order.
 *
 * @returns {State}
 */
export function createInitialState() {
	return {
		view: { w: 0, h: 0, dpr: 1 },
		phase: PHASE.MENU,
		score: 0,
		lives: MAX_LIVES,
		best: 0,
		isHolding: false,
		airFlapTime: 0,
		respawning: false,
		paused: false,
		chick: {
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
			r: 22,
			onGround: false,
			rotation: 0,
			flapTime: 0,
			deathTime: 0,
			coyoteTime: 0,
			jumpBuffer: 0,
			lastSafePlatform: null,
			launched: false,
			hitFlash: 0,
		},
		platforms: [],
		cameraX: 0,
		nextPlatformX: 0,
		nextPlatformIndex: 0,
		recentEnemyFlags: [],
		bubbles: [],
		splashes: [],
		clouds: [],
		feathers: [],
		dyingEnemies: [],
		rng: Math.random,
	};
}

/**
 * Repopulate the drifting background clouds. Needs `view` to be set.
 *
 * @param {State} state
 */
export function initClouds(state) {
	const { view, rng } = state;
	state.clouds = [];
	for (let i = 0; i < 6; i++) {
		state.clouds.push({
			x: rng() * view.w * 2,
			y: 30 + rng() * (view.h * 0.3),
			scale: 0.6 + rng() * 0.8,
			speed: 10 + rng() * 20,
		});
	}
}

/**
 * Reset the world to a fresh run laid out for the current screen: clear all
 * entity arrays, seed the first island and a few ahead (all in the no-enemy
 * zone), place the chick on the first island, and re-init the clouds. The only
 * UI poke is zeroing the score readout.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function resetGame(state, effects) {
	const { view, chick } = state;
	state.platforms = [];
	state.bubbles = [];
	state.splashes = [];
	state.feathers = [];
	state.dyingEnemies = [];
	state.cameraX = 0;
	state.score = 0;
	effects.setScore(0);
	state.nextPlatformIndex = 0;
	state.recentEnemyFlags = [];

	// First platform — start standing on it.
	const startW = 140;
	const startTop = view.h * 0.62;
	const first = {
		x: 40,
		top: startTop,
		w: startW,
		scored: true,
		index: state.nextPlatformIndex++,
		enemy: /** @type {Enemy | null} */ (null),
	};
	state.platforms.push(first);

	// Generate a few ahead — the initial 8 are all safe (within the no-enemy zone).
	let nx = 40 + startW + 25;
	for (let i = 0; i < 8; i++) {
		const p = makePlatform(state, nx, state.nextPlatformIndex++);
		state.recentEnemyFlags.push(false);
		state.platforms.push(p);
		nx = p.x + p.w + 15 + state.rng() * 25;
	}
	state.nextPlatformX = nx;

	// Place chick on the first platform.
	chick.x = 40 + startW / 2;
	chick.y = startTop - chick.r;
	chick.vx = 0;
	chick.vy = 0;
	chick.onGround = true;
	chick.rotation = 0;
	chick.flapTime = 0;
	chick.deathTime = 0;
	chick.coyoteTime = 0;
	chick.jumpBuffer = 0;
	chick.launched = false;
	chick.lastSafePlatform = first;

	initClouds(state);
}

/**
 * Begin a live run: reset the world, refill lives, hide the overlays, flip to
 * PLAY, and give the chick an initial forward velocity so motion is visible
 * immediately.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function startGame(state, effects) {
	resetGame(state, effects);
	state.lives = MAX_LIVES;
	state.airFlapTime = 0;
	effects.renderLives(state.lives);
	state.respawning = false;
	state.isHolding = false;
	state.phase = PHASE.PLAY;
	effects.hideOverlays();
	state.chick.vx = forwardVel(state);
}
