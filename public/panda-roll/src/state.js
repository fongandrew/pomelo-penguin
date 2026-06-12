/**
 * The central threaded state object plus its phase-transition mutators.
 * Everything the sim, renderer, HUD and tests need hangs off one `State`.
 */

import { PHYS } from './constants.js';
import { heightAt } from './terrain.js';

/** @typedef {import('./course.js').Course} Course */
/** @typedef {import('./course.js').Tier} Tier */

/** @typedef {'title' | 'playing' | 'paused' | 'finished'} Phase */
/** @typedef {'roll' | 'glide' | 'walk'} Form */

/**
 * Transient per-tick happenings, consumed by render/audio/HUD then cleared by
 * the main loop. The sim never talks to the DOM or WebAudio directly.
 *
 * @typedef {(
 * 	| { type: 'pickup', tier: Tier, value: number, chain: number, multiplier: number, x: number, y: number, z: number }
 * 	| { type: 'jump', charge: number }
 * 	| { type: 'land', impact: number, slam: boolean }
 * 	| { type: 'bounce' }
 * 	| { type: 'hit' }
 * 	| { type: 'tuck', tucked: boolean }
 * 	| { type: 'finish' }
 * )} GameEvent
 */

/**
 * @typedef {object} Panda
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} vx
 * @property {number} vy
 * @property {number} vz
 * @property {boolean} tucked
 * @property {boolean} grounded
 * @property {Form} form
 * @property {number} charge   -1 when not charging, else 0..1.
 * @property {number} spin     Accumulated roll angle (render-only).
 * @property {string} surface  Surface id under the panda.
 */

/**
 * @typedef {object} Result
 * @property {number} collectibles
 * @property {number} comboBonus
 * @property {number} timeBonus
 * @property {number} airBonus
 * @property {number} total
 * @property {number} time
 */

/**
 * @typedef {object} State
 * @property {Phase} phase
 * @property {Course} course
 * @property {Panda} panda
 * @property {{ steer: number, jumpHeld: boolean }} input
 * @property {number} clock    Run timer in seconds; frozen while paused.
 * @property {number} airTime  Total airborne/glide seconds this run.
 * @property {{ chain: number, timer: number, multiplier: number }} combo
 * @property {boolean[]} collected  Parallel to course.collectibles.
 * @property {number} collectBase
 * @property {number} comboBonus
 * @property {Result | null} result
 * @property {GameEvent[]} events
 */

/**
 * @param {Course} course
 * @returns {State}
 */
export function createState(course) {
	return {
		phase: 'title',
		course,
		panda: spawnPanda(course),
		input: { steer: 0, jumpHeld: false },
		clock: 0,
		airTime: 0,
		combo: { chain: 0, timer: 0, multiplier: 1 },
		collected: course.collectibles.map(() => false),
		collectBase: 0,
		comboBonus: 0,
		result: null,
		events: [],
	};
}

/**
 * @param {Course} course
 * @returns {Panda}
 */
function spawnPanda(course) {
	return {
		x: 0,
		y: heightAt(course, 0, course.startZ) + PHYS.pandaRadius,
		z: course.startZ,
		vx: 0,
		vy: 0,
		vz: 0,
		tucked: true,
		grounded: true,
		form: 'roll',
		charge: -1,
		spin: 0,
		surface: 'grass',
	};
}

/**
 * Reset the run and start playing (also used by Restart).
 *
 * @param {State} state
 */
export function startRun(state) {
	state.panda = spawnPanda(state.course);
	state.input.steer = 0;
	state.input.jumpHeld = false;
	state.clock = 0;
	state.airTime = 0;
	state.combo = { chain: 0, timer: 0, multiplier: 1 };
	state.collected = state.course.collectibles.map(() => false);
	state.collectBase = 0;
	state.comboBonus = 0;
	state.result = null;
	state.events.length = 0;
	state.phase = 'playing';
}

/** @param {State} state */
export function pauseRun(state) {
	if (state.phase === 'playing') state.phase = 'paused';
}

/** @param {State} state */
export function resumeRun(state) {
	if (state.phase === 'paused') state.phase = 'playing';
}

/** @param {State} state */
export function quitToTitle(state) {
	state.phase = 'title';
}

/**
 * Tuck ↔ untuck. What untucked means (glide vs walk) is derived by the
 * physics step from `grounded` — this just flips intent.
 *
 * @param {State} state
 */
export function toggleTuck(state) {
	if (state.phase !== 'playing') return;
	state.panda.tucked = !state.panda.tucked;
	state.events.push({ type: 'tuck', tucked: state.panda.tucked });
}
