import { vi } from 'vitest';

import { startRace } from '../../public/rabbit-race/src/game.js';
import { createInitialState } from '../../public/rabbit-race/src/state.js';

/** @typedef {import('../../public/rabbit-race/src/ui.js').Effects} Effects */
/** @typedef {import('../../public/rabbit-race/src/state.js').State} State */
/** @typedef {import('../../public/rabbit-race/src/state.js').RaceMode} RaceMode */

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
		showEndCard: vi.fn(),
		hideOverlays: vi.fn(),
		saveBest: vi.fn(),
		play: vi.fn(),
		unlockAudio: vi.fn(),
		...overrides,
	};
}

/**
 * A race on a fixed seed with the countdown already over.
 *
 * @param {RaceMode} [mode]
 * @param {number} [seed]
 * @returns {{ state: State, effects: Effects }}
 */
export function raceState(mode = 'solo', seed = 7) {
	const state = createInitialState(seed, { type: 'snow', outfit: 'tee' });
	state.rng = () => 0.5;
	const effects = stubEffects();
	startRace(state, effects, mode, seed, { type: 'cocoa', outfit: 'cape' });
	state.countdownMs = 0;
	state.mode = 'race';
	return { state, effects };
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
		'clearRect',
		'fillText',
		'clip',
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
