/**
 * Central game state: shared typedefs and the state factory. The `State`
 * object is a plain data bag threaded as the first argument through every
 * subsystem — no module-level mutable game state anywhere. Matter engine/world
 * live on the state too; world.js (re)builds them per level. DOM and audio
 * side effects go through the `Effects` object from ui.js.
 */

import { H, W } from './constants.js';
import { LEVELS } from './levels.js';

/** @typedef {import('./matter.js').GameBody} GameBody */
/** @typedef {import('./items.js').ItemKind} ItemKind */
/** @typedef {import('./levels.js').Level} Level */

/** @typedef {'select' | 'play' | 'won'} Mode */

/**
 * @typedef {object} Cam
 * @property {number} x
 * @property {number} y
 * @property {number} z Zoom factor (1 = whole logical viewport).
 * @property {boolean} follow Camera tracks the hamster until the player pans.
 */

/**
 * @typedef {object} Shark
 * @property {number} x0
 * @property {number} x1
 * @property {number} x
 * @property {number} dir
 * @property {number} v
 * @property {'swim' | 'lunge'} state
 * @property {number} t Lunge progress 0..1.
 * @property {number} cool Post-lunge cooldown ms.
 * @property {number} face Lunge facing (±1).
 */

/**
 * @typedef {object} Fish
 * @property {number} x
 * @property {number} period
 * @property {number} phase
 * @property {number} r
 * @property {boolean} up
 * @property {number} y
 * @property {number} p Cycle progress 0..1.
 */

/**
 * @typedef {object} Crab
 * @property {number} island Island index it patrols.
 * @property {number} x World X.
 * @property {number} dir
 * @property {number} cool Re-pinch cooldown ms.
 */

/**
 * @typedef {object} Volcano
 * @property {number} island
 * @property {number} period
 * @property {number} phase
 * @property {'calm' | 'warn' | 'erupt'} state
 * @property {number} p Cycle progress 0..1.
 */

/**
 * @typedef {object} Charging
 * @property {number} dir
 * @property {HTMLElement | null} btn
 * @property {number} start
 * @property {number} c Charge 0..1.
 * @property {boolean} cancel
 * @property {boolean} [aim] Drag-to-aim gesture: `c` comes from drag distance, not hold time.
 */

/**
 * @typedef {object} Drag
 * @property {GameBody} b
 * @property {number} dx
 * @property {number} dy
 * @property {number} tx
 * @property {number} ty
 * @property {number} sx
 * @property {number} sy
 * @property {boolean} moved
 * @property {boolean} offscreen Pointer left the canvas — release returns the item to the tray.
 */

/** @typedef {{ x: number, y: number, vx: number, vy: number, life: number, c: string }} Particle */
/** @typedef {{ x: number, y: number, s: number, dir: number, v: number }} Ambient */

/**
 * @typedef {object} State
 * @property {Mode} mode
 * @property {number} levelIndex
 * @property {Level} level
 * @property {import('matter-js').Engine | null} engine
 * @property {GameBody | null} ham
 * @property {Cam} cam
 * @property {{ w: number, h: number }} view Visible world window in world units at zoom 1. The
 *   canvas fills its box and `resize()` widens/heightens this instead of letterboxing, so the
 *   world scale stays "fit W×H" while odd viewports simply see more world. Never smaller than W×H.
 * @property {number} checkpoint Island index the hamster respawns on.
 * @property {number} invuln Ms of post-respawn hazard immunity left.
 * @property {Partial<Record<ItemKind, number>>} inv Tray counts.
 * @property {Set<GameBody>} touching Bodies currently in contact with the hamster.
 * @property {number} coyote Ms of jump grace after leaving the ground.
 * @property {number} gEst Self-calibrated gravity (px/frame²) for the jump predictor.
 * @property {number} prevVy Hamster vy last frame, for the gravity estimator.
 * @property {Charging | null} charging
 * @property {Drag | null} drag
 * @property {{ lastX: number, lastY: number } | null} pan
 * @property {number} timeMs Accumulated play-time — drives fish/waves/wind/current cycles.
 * @property {Shark[]} sharks
 * @property {Fish[]} fish
 * @property {Crab[]} crabs
 * @property {Volcano[]} volcanoes
 * @property {'calm' | 'warn' | 'gust'} windState
 * @property {boolean} windPushed True while an unsheltered gust is shoving the hamster.
 * @property {Particle[]} particles
 * @property {Particle[]} sparkles
 * @property {Ambient[]} ambient
 * @property {boolean} paused Test hook — freezes simulation while draw continues.
 * @property {() => number} rng Hookable RNG for deterministic tests.
 */

/**
 * Camera Y for a view with no vertical scroll room: a view taller than the
 * world can't pan, so the world band is centred and the extra pixels split
 * between sky and sea. Null when the view is short enough to scroll.
 *
 * @param {State} state
 * @returns {number | null}
 */
export function pinnedCamY(state) {
	const vh = state.view.h / state.cam.z;
	return vh >= H ? (H - vh) / 2 : null;
}

/**
 * Fresh state for a given level index. World bodies are NOT built here —
 * call `buildWorld(state)` (world.js) after, so tests can inspect the plain
 * state without Matter.
 *
 * @param {number} [levelIndex]
 * @returns {State}
 */
export function createInitialState(levelIndex = 0) {
	const level = LEVELS[levelIndex] ?? /** @type {Level} */ (LEVELS[0]);
	return {
		mode: 'select',
		levelIndex,
		level,
		engine: null,
		ham: null,
		cam: { x: 0, y: 0, z: 1, follow: true },
		view: { w: W, h: H },
		checkpoint: 0,
		invuln: 0,
		inv: {},
		touching: new Set(),
		coyote: 0,
		gEst: 0.28,
		prevVy: 0,
		charging: null,
		drag: null,
		pan: null,
		timeMs: 0,
		sharks: [],
		fish: [],
		crabs: [],
		volcanoes: [],
		windState: 'calm',
		windPushed: false,
		particles: [],
		sparkles: [],
		ambient: [],
		paused: false,
		rng: Math.random,
	};
}
