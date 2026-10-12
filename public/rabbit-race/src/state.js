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
 * - contested: `contest` (the carrot, searched bushes, winner) — changed only
 *   by claims (carrot.js), which online play orders through the relay.
 * The local player is always `runners[0]`. Online, the other players are
 * `remote` runners whose positions come from their owners' snapshots
 * (multi.js), never from local physics.
 */

import { freshContest } from './carrot.js';
import { generateCourse } from './course.js';

/** @typedef {import('./course.js').Course} Course */
/** @typedef {import('./bunny.js').Look} Look */
/** @typedef {import('./carrot.js').Contest} Contest */
/** @typedef {import('./carrot.js').Claim} Claim */

/** @typedef {'station' | 'countdown' | 'race' | 'done'} Mode */

/**
 * @typedef {object} Charge
 * @property {number} dir -1 or 1.
 * @property {number} c Charge so far, 0..1.
 * @property {boolean} cancel Release would cancel (pointer slid off the button).
 * @property {boolean} aim Drag-to-aim: `c` follows the drag instead of the clock.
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
 * @property {boolean} remote Driven by another player's snapshots, not local physics.
 * @property {boolean} stale A remote whose player dropped out (drawn faded).
 */

/**
 * The online session, as the game sees it (implemented in multi.js). Kept as
 * an interface here so game.js never imports the network layer.
 *
 * @typedef {object} Link
 * @property {(claim: Claim) => void} claim Send a claim for the local player;
 *   it's applied optimistically and rolled back if the relay's order refuses it.
 * @property {() => number} raceTime The shared race clock: ms since "Go!"
 *   (negative during the countdown).
 * @property {(dt: number) => void} frame Per-frame upkeep: move remote runners,
 *   send our snapshot.
 * @property {() => import('./ui.js').OnlineEnd} endInfo Who starts the next race.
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
 * @property {boolean} paused
 * @property {number} seed
 * @property {Course} course
 * @property {number} t Race clock in ms (0 at "Go!").
 * @property {number} countdownMs
 * @property {number} clock Free-running animation clock in ms (never paused by mode).
 * @property {Runner[]} runners
 * @property {Contest} contest Carrot, searched bushes, winner.
 * @property {number[]} rustle Per-bush shake timer (ms), purely cosmetic.
 * @property {Link | null} link The online session, or null for solo play.
 * @property {boolean} claimedFinish Already sent our finish claim this carry.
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
		paused: false,
		seed,
		course: generateCourse(seed),
		t: 0,
		countdownMs: 0,
		clock: 0,
		runners: [],
		contest: freshContest(0),
		rustle: [],
		link: null,
		claimedFinish: false,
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
