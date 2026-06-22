import { vi } from 'vitest';

import { createInitialState } from '../../public/jumpy-chick/src/state.js';

/** @typedef {import('../../public/jumpy-chick/src/ui.js').Effects} Effects */
/** @typedef {import('../../public/jumpy-chick/src/state.js').State} State */

/**
 * A no-op Effects stub backed by vitest mocks, so tests can assert on UI pokes
 * without a DOM. `readBest` returns 0 unless overridden.
 *
 * @param {Partial<Effects>} [overrides]
 * @returns {Effects}
 */
export function stubEffects(overrides = {}) {
	return {
		setScore: vi.fn(),
		setBest: vi.fn(),
		renderLives: vi.fn(),
		showGameOver: vi.fn(),
		revealGameOverOverlay: vi.fn(),
		hideOverlays: vi.fn(),
		readBest: vi.fn(() => 0),
		writeBest: vi.fn(),
		unlockAudio: vi.fn(),
		playCatStomp: vi.fn(),
		...overrides,
	};
}

/**
 * A fresh state sized to a fixed 800×600 viewport, with an optional deterministic
 * RNG so platform generation is reproducible.
 *
 * @param {{ rng?: () => number }} [opts]
 * @returns {State}
 */
export function makeState({ rng } = {}) {
	const state = createInitialState();
	state.view = { w: 800, h: 600, dpr: 1 };
	if (rng) state.rng = rng;
	return state;
}
