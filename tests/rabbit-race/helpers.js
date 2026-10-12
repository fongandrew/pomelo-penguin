import { vi } from 'vitest';

import { groundAt } from '../../public/rabbit-race/src/course.js';
import { makeRunner, startRace } from '../../public/rabbit-race/src/game.js';
import { createInitialState } from '../../public/rabbit-race/src/state.js';

/** @typedef {import('../../public/rabbit-race/src/ui.js').Effects} Effects */
/** @typedef {import('../../public/rabbit-race/src/state.js').State} State */

/**
 * A no-op Effects stub backed by vitest mocks, so tests can assert on UI pokes
 * without a DOM.
 *
 * @param {Partial<Effects>} [overrides]
 * @returns {Effects}
 */
export function stubEffects(overrides = {}) {
	return {
		updateHud: vi.fn(),
		updateTimer: vi.fn(),
		toast: vi.fn(),
		setCountdown: vi.fn(),
		setTake: vi.fn(),
		setChargeFill: vi.fn(),
		showHint: vi.fn(),
		hideHint: vi.fn(),
		toggleHelp: vi.fn(),
		hideHelp: vi.fn(),
		showStation: vi.fn(),
		showLobby: vi.fn(),
		showEndCard: vi.fn(),
		hideOverlays: vi.fn(),
		saveBest: vi.fn(),
		play: vi.fn(),
		unlockAudio: vi.fn(),
		...overrides,
	};
}

/**
 * A race on a fixed seed with the countdown already over. `others` adds that
 * many extra remote runners (positioned by hand) for the carrot's contested rules.
 *
 * @param {number} [seed]
 * @param {number} [others]
 * @returns {{ state: State, effects: Effects }}
 */
export function raceState(seed = 7, others = 0) {
	const state = createInitialState(seed, { type: 'white', outfit: 'outfit1' });
	state.rng = () => 0.5;
	const effects = stubEffects();
	startRace(state, effects, seed);
	for (let i = 1; i <= others; i++) {
		state.runners.push(
			makeRunner(i, `Bunny ${i}`, { type: 'brown', outfit: 'outfit5' }, 120, true),
		);
	}
	state.countdownMs = 0;
	state.mode = 'race';
	return { state, effects };
}

/**
 * Stand runner `id` on the ground at `x`.
 *
 * @param {State} state
 * @param {number} id
 * @param {number} x
 */
export function put(state, id, x) {
	const r = state.runners[id];
	if (!r) throw new Error(`no runner ${id}`);
	r.x = x;
	r.y = groundAt(state.course, x);
}

/**
 * Stand runner `id` right at hiding place `k` (on its level — up on the
 * platform or hilltop for a carrot lying in the open).
 *
 * @param {State} state
 * @param {number} id
 * @param {number} k
 */
export function atSpot(state, id, k) {
	const r = state.runners[id];
	const s = state.course.spots[k];
	if (!r || !s) throw new Error(`no runner ${id} or spot ${k}`);
	r.x = s.x;
	r.y = s.y;
}

/**
 * A recording stub for CanvasRenderingContext2D: every method is a no-op
 * that logs its name, so draw code can run headless.
 *
 * @returns {{ ctx: CanvasRenderingContext2D, calls: string[] }}
 */
export function stubCtx() {
	/** @type {string[]} */
	const calls = [];
	const methods = [
		'save',
		'restore',
		'translate',
		'scale',
		'rotate',
		'setTransform',
		'beginPath',
		'closePath',
		'moveTo',
		'lineTo',
		'arc',
		'arcTo',
		'ellipse',
		'quadraticCurveTo',
		'fill',
		'stroke',
		'fillRect',
		'rect',
		'clearRect',
		'fillText',
		'clip',
		'drawImage',
	];
	const gradient = { addColorStop() {} };
	/** @type {any} */
	const ctx = {
		canvas: { width: 1100, height: 600 },
		measureText: () => ({ width: 10 }),
		createLinearGradient: () => gradient,
		createRadialGradient: () => gradient,
	};
	for (const m of methods) {
		ctx[m] = () => {
			calls.push(m);
		};
	}
	return { ctx: /** @type {CanvasRenderingContext2D} */ (ctx), calls };
}
