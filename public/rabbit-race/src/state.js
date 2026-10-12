/**
 * Central game state: shared typedefs and the state factory. The `State`
 * object is a plain data bag threaded as the first argument through every
 * subsystem — no module-level mutable game state anywhere. DOM and audio side
 * effects go through the `Effects` object from ui.js.
 *
 * The shape is laid out along the multiplayer engine's three state categories
 * so a networked version can slot in without a rewrite:
 * - seed-derived: `course` (plus smashers/flames computed from `t`) — never sent;
 * - owned: each entry of `runners` — only its owner moves it;
 * - contested: `carrot` and `spots` — whoever grabs first wins.
 * The local player is always `runners[0]`; everyone else is driven by a
 * controller (today the CPU brain in ai.js, later a remote client).
 */

import { generateCourse } from './course.js';

/** @typedef {import('./course.js').Course} Course */
/** @typedef {import('./bunny.js').Look} Look */

/** @typedef {'station' | 'countdown' | 'race' | 'done'} Mode */
/** @typedef {'rival' | 'solo'} RaceMode */

/**
 * @typedef {object} Charge
 * @property {number} dir -1 or 1.
 * @property {number} c Charge so far, 0..1.
 * @property {boolean} cancel Release would cancel (pointer slid off the button).
 * @property {number} target CPU only: release once `c` reaches this (else NaN).
 * @property {boolean} aim Drag-to-aim: `c` follows the drag instead of the clock.
 */

/**
 * @typedef {object} AiState
 * @property {number} wait ms before the brain thinks again.
 * @property {number} takeTimer ms spent within reach of the carrot holder.
 * @property {() => number} rng
 */

/**
 * @typedef {object} Runner
 * @property {number} id Index in `state.runners`.
 * @property {string} name
 * @property {Look} look
 * @property {number} x Feet position, world px.
 * @property {number} y
 * @property {number} vx px/s.
 * @property {number} vy
 * @property {boolean} grounded
 * @property {number} facing -1 or 1.
 * @property {Charge | null} charge
 * @property {number} hurtMs Frozen in a bonk while > 0; respawns when it runs out.
 * @property {string} hurtKind Which obstacle kind did it (for the poof style).
 * @property {number} hurtOb Obstacle index that did it.
 * @property {number} invulnMs
 * @property {number} landMs Squash timer after landing.
 * @property {AiState | null} ai Non-null for CPU runners.
 */

/**
 * The golden carrot. `hidden` = still in its bush; `ground` = dropped at
 * (x, GROUND_Y); `held` = carried by `holder`.
 *
 * @typedef {object} Carrot
 * @property {'hidden' | 'ground' | 'held'} at
 * @property {number} x
 * @property {number} holder Runner id, or -1.
 * @property {number} guard ms left before it can be taken again.
 */

/**
 * @typedef {object} SpotState
 * @property {boolean} searched
 * @property {number} rustleMs
 */

/**
 * @typedef {object} Particle
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} life ms left.
 * @property {number} max Starting life.
 * @property {number} r
 * @property {string} color
 * @property {number} g Gravity multiplier (0 floats).
 */

/**
 * @typedef {object} Result
 * @property {number} winner Runner id who crossed with the carrot.
 * @property {number} time Race time in ms.
 * @property {boolean} best New solo best.
 */

/**
 * @typedef {object} State
 * @property {Mode} mode
 * @property {RaceMode} raceMode
 * @property {boolean} paused
 * @property {number} seed
 * @property {Course} course
 * @property {number} t Race clock in ms (0 at "Go!").
 * @property {number} countdownMs
 * @property {number} clock Free-running animation clock in ms (never paused by mode).
 * @property {Runner[]} runners
 * @property {Carrot} carrot
 * @property {SpotState[]} spots
 * @property {{ x: number, y: number }} cam
 * @property {{ w: number, h: number }} view Visible world window (≥ W×H).
 * @property {Particle[]} particles
 * @property {Look} look The player's chosen look (from the changing station).
 * @property {number | null} bestSolo Best solo time in ms.
 * @property {Result | null} result
 * @property {boolean} warnedFinish Already told the player they need the carrot.
 * @property {() => number} rng Cosmetic randomness (particles).
 */

/**
 * @param {number} seed
 * @param {Look} look
 * @returns {State}
 */
export function createInitialState(seed, look) {
	return {
		mode: 'station',
		raceMode: 'rival',
		paused: false,
		seed,
		course: generateCourse(seed),
		t: 0,
		countdownMs: 0,
		clock: 0,
		runners: [],
		carrot: { at: 'hidden', x: 0, holder: -1, guard: 0 },
		spots: [],
		cam: { x: 0, y: 0 },
		view: { w: 1100, h: 600 },
		particles: [],
		look,
		bestSolo: null,
		result: null,
		warnedFinish: false,
		rng: Math.random,
	};
}
