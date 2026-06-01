import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PHASE } from '../../public/jumpy-chick/src/constants.js';
import { gameOver, loseLife } from '../../public/jumpy-chick/src/lifecycle.js';
import { makeState, stubEffects } from './helpers.js';

/** @typedef {import('../../public/jumpy-chick/src/state.js').Platform} Platform */

/** @returns {Platform} */
function safePlatform() {
	return { x: 200, top: 300, w: 120, scored: true, index: 1, enemy: null };
}

describe('loseLife', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('decrements lives and respawns on the safe island after 600ms', () => {
		const state = makeState();
		const effects = stubEffects();
		const p = safePlatform();
		state.platforms = [p];
		state.chick.lastSafePlatform = p;
		state.lives = 3;

		loseLife(state, effects);
		expect(state.lives).toBe(2);
		expect(state.respawning).toBe(true);
		expect(effects.renderLives).toHaveBeenCalledWith(2, 2);

		vi.advanceTimersByTime(600);
		expect(state.respawning).toBe(false);
		expect(state.chick.x).toBe(p.x + p.w / 2);
		expect(state.chick.launched).toBe(false);
		expect(state.chick.onGround).toBe(false);
	});

	it('triggers game over when the last life is lost', () => {
		const state = makeState();
		const effects = stubEffects();
		state.phase = PHASE.PLAY;
		state.lives = 1;

		loseLife(state, effects);

		expect(state.lives).toBe(0);
		expect(state.phase).toBe(PHASE.OVER);
	});
});

describe('gameOver', () => {
	it('persists a new best only when the score beats the stored best', () => {
		const state = makeState();
		const effects = stubEffects({ readBest: () => 5 });
		state.phase = PHASE.PLAY;
		state.score = 10;

		gameOver(state, effects);

		expect(state.phase).toBe(PHASE.OVER);
		expect(state.best).toBe(10);
		expect(effects.writeBest).toHaveBeenCalledWith(10);
		expect(effects.setBest).toHaveBeenCalledWith(10);
		expect(effects.showGameOver).toHaveBeenCalledWith(10, true);
	});

	it('does not persist when the score falls short of the best', () => {
		const state = makeState();
		const effects = stubEffects({ readBest: () => 5 });
		state.phase = PHASE.PLAY;
		state.score = 3;

		gameOver(state, effects);

		expect(effects.writeBest).not.toHaveBeenCalled();
		expect(effects.showGameOver).toHaveBeenCalledWith(3, false);
	});

	it('is a no-op when not currently playing', () => {
		const state = makeState();
		const effects = stubEffects();
		state.phase = PHASE.MENU;

		gameOver(state, effects);

		expect(effects.showGameOver).not.toHaveBeenCalled();
	});
});
