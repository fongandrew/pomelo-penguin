import { vi } from 'vitest';

import { createInitialState } from '../../public/bronty-notes/src/state.js';
import { computeLayout } from '../../public/bronty-notes/src/view.js';

/** @typedef {import('../../public/bronty-notes/src/ui.js').Effects} Effects */
/** @typedef {import('../../public/bronty-notes/src/audio.js').Audio} Audio */
/** @typedef {import('../../public/bronty-notes/src/state.js').State} State */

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
		setStreak: vi.fn(),
		keyDown: vi.fn(),
		setupKeyboard: vi.fn(),
		showLevelSelect: vi.fn(),
		showPractice: vi.fn(),
		setPracticeClefUI: vi.fn(),
		setModeUI: vi.fn(),
		setBackVisible: vi.fn(),
		setHudVisible: vi.fn(),
		showResults: vi.fn(),
		hideOverlays: vi.fn(),
		readBest: vi.fn(() => 0),
		writeBest: vi.fn(),
		readMode: vi.fn(
			() => /** @type {import('../../public/bronty-notes/src/state.js').Mode} */ ('turn'),
		),
		writeMode: vi.fn(),
		setMuteUI: vi.fn(),
		setVolumeUI: vi.fn(),
		readMuted: vi.fn(() => false),
		writeMuted: vi.fn(),
		readVolume: vi.fn(() => 0.8),
		writeVolume: vi.fn(),
		...overrides,
	};
}

/**
 * A silent Audio stub backed by vitest mocks.
 *
 * @param {Partial<Audio>} [overrides]
 * @returns {Audio}
 */
export function stubAudio(overrides = {}) {
	return {
		ensure: vi.fn(),
		playNote: vi.fn(),
		sparkle: vi.fn(),
		setMuted: vi.fn(),
		isMuted: vi.fn(() => true),
		setVolume: vi.fn(),
		getVolume: vi.fn(() => 0.8),
		...overrides,
	};
}

/**
 * A fresh state sized to a fixed 800×600 viewport with its layout computed, so
 * scoring/geometry helpers have real numbers to work with.
 *
 * @param {{ rng?: () => number }} [opts]
 * @returns {State}
 */
export function makeState({ rng } = {}) {
	const state = createInitialState();
	state.view = { w: 800, h: 600, dpr: 1 };
	state.layout = computeLayout(state.view);
	if (rng) state.rng = rng;
	return state;
}
