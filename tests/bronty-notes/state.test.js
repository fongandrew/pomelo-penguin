import { describe, expect, it } from 'vitest';

import { LEAD_IN, PHASE, TAIL } from '../../public/bronty-notes/src/constants.js';
import { getLevel, secondsPerBeat } from '../../public/bronty-notes/src/levels.js';
import {
	createInitialState,
	goToLevelSelect,
	resetGame,
	songEndTime,
	startGame,
} from '../../public/bronty-notes/src/state.js';
import { makeState, stubEffects } from './helpers.js';

describe('createInitialState', () => {
	it('starts in the menu with zeroed meters and empty collections', () => {
		const state = createInitialState();
		expect(state.phase).toBe(PHASE.MENU);
		expect(state.score).toBe(0);
		expect(state.streak).toBe(0);
		expect(state.leaves).toEqual([]);
		expect(state.rng).toBe(Math.random);
	});
});

describe('resetGame', () => {
	it('builds one leaf per note, spaced a beat apart after the lead-in', () => {
		const state = makeState();
		const effects = stubEffects();
		resetGame(state, effects, 1);

		const level = getLevel(1);
		const spb = secondsPerBeat(level);
		expect(state.leaves).toHaveLength(level.sequence.length);

		const first = state.leaves[0];
		const second = state.leaves[1];
		if (!first || !second) throw new Error('missing leaves');
		expect(first.name).toBe(level.sequence[0]);
		expect(first.tAtLine).toBeCloseTo(LEAD_IN);
		expect(second.tAtLine - first.tAtLine).toBeCloseTo(spb);
		expect(state.leaves.every((l) => l.state === 'pending')).toBe(true);
	});

	it('resets the meters and parks Bronty at rest, poking the HUD', () => {
		const state = makeState();
		const effects = stubEffects();
		state.score = 9;
		state.streak = 4;
		resetGame(state, effects, 1);

		expect(state.score).toBe(0);
		expect(state.streak).toBe(0);
		expect(state.clock).toBe(0);
		expect(state.bronty.mode).toBe('rest');
		expect(effects.setScore).toHaveBeenCalledWith(0);
		expect(effects.setStreak).toHaveBeenCalledWith(0);
	});
});

describe('songEndTime', () => {
	it('is the last leaf time plus the trailing tail', () => {
		const state = makeState();
		resetGame(state, stubEffects(), 1);
		const last = Math.max(...state.leaves.map((l) => l.tAtLine));
		expect(songEndTime(state)).toBeCloseTo(last + TAIL);
	});
});

describe('startGame', () => {
	it('flips to PLAY and hides the overlays', () => {
		const state = makeState();
		const effects = stubEffects();
		startGame(state, effects, 1);
		expect(state.phase).toBe(PHASE.PLAY);
		expect(effects.hideOverlays).toHaveBeenCalled();
	});
});

describe('goToLevelSelect', () => {
	it('flips to SELECT and renders the grid with the unlock state', () => {
		const state = makeState();
		const effects = stubEffects({ readUnlocked: () => 2 });
		goToLevelSelect(state, effects);
		expect(state.phase).toBe(PHASE.SELECT);
		expect(effects.showLevelSelect).toHaveBeenCalledWith(expect.any(Array), 2);
	});
});
