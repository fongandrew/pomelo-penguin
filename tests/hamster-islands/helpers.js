import Matter from 'matter-js';
import { vi } from 'vitest';

import { createInitialState } from '../../public/hamster-islands/src/state.js';
import { buildWorld } from '../../public/hamster-islands/src/world.js';

/** @typedef {import('../../public/hamster-islands/src/ui.js').Effects} Effects */
/** @typedef {import('../../public/hamster-islands/src/state.js').State} State */
/** @typedef {import('../../public/hamster-islands/src/matter.js').GameBody} GameBody */

// The game reads Matter from a lazy global (src/matter.js) because the browser
// loads a vendored UMD build. Tests supply the matter-js devDependency instead;
// the assignment here runs at import time, before any test touches physics.
/** @type {{ Matter?: typeof import('matter-js') }} */ (globalThis).Matter = Matter;

/**
 * A no-op Effects stub backed by vitest mocks, so tests can assert on UI pokes
 * without a DOM.
 *
 * @param {Partial<Effects>} [overrides]
 * @returns {Effects}
 */
export function stubEffects(overrides = {}) {
	return {
		setLevelLabel: vi.fn(),
		buildTray: vi.fn(),
		updateTray: vi.fn(),
		setTrayHandler: vi.fn(),
		toast: vi.fn(),
		showHint: vi.fn(),
		hideHint: vi.fn(),
		toggleHelp: vi.fn(),
		hideHelp: vi.fn(),
		setChargeFill: vi.fn(),
		showLevelSelect: vi.fn(),
		showEndCard: vi.fn(),
		hideOverlays: vi.fn(),
		play: vi.fn(),
		unlockAudio: vi.fn(),
		...overrides,
	};
}

/**
 * A fresh state with a live Matter world built for the given level, already in
 * play mode. Returns the hamster body separately so tests don't have to
 * null-guard `state.ham` everywhere.
 *
 * @param {number} [levelIndex]
 * @returns {{ state: State, ham: GameBody }}
 */
export function makeWorld(levelIndex = 0) {
	const state = createInitialState(levelIndex);
	buildWorld(state);
	state.mode = 'play';
	const ham = /** @type {GameBody} */ (state.ham);
	return { state, ham };
}
