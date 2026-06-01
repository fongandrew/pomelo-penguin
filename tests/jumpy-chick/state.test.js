import { describe, expect, it } from 'vitest';

import { PHASE } from '../../public/jumpy-chick/src/constants.js';
import { createInitialState, resetGame } from '../../public/jumpy-chick/src/state.js';
import { forwardVel, waterY } from '../../public/jumpy-chick/src/view.js';
import { makeState, stubEffects } from './helpers.js';

describe('createInitialState', () => {
	it('starts in the menu with full lives and empty collections', () => {
		const state = createInitialState();
		expect(state.phase).toBe(PHASE.MENU);
		expect(state.lives).toBe(5);
		expect(state.score).toBe(0);
		expect(state.platforms).toEqual([]);
		expect(state.dyingEnemies).toEqual([]);
		expect(state.rng).toBe(Math.random);
	});
});

describe('forwardVel', () => {
	it('holds at the base speed through island 60', () => {
		const state = makeState();
		state.score = 0;
		expect(forwardVel(state)).toBe(200);
		state.score = 60;
		expect(forwardVel(state)).toBe(200);
	});

	it('ramps after island 60 and caps at 3× by island 210', () => {
		const state = makeState();
		state.score = 61;
		expect(forwardVel(state)).toBeCloseTo(200 * (1 + 2 * (1 / 150)));
		state.score = 210;
		expect(forwardVel(state)).toBe(600);
		state.score = 500; // stays capped
		expect(forwardVel(state)).toBe(600);
	});
});

describe('waterY', () => {
	it('is 78% of the screen height', () => {
		const state = makeState();
		expect(waterY(state)).toBeCloseTo(600 * 0.78);
	});
});

describe('resetGame', () => {
	it('seeds the opening run and stands the chick on the first island', () => {
		const state = makeState({ rng: () => 0.5 });
		const effects = stubEffects();
		resetGame(state, effects);

		// First island + 8 generated ahead.
		expect(state.platforms).toHaveLength(9);
		const first = state.platforms[0];
		if (!first) throw new Error('no first platform');
		expect(first.scored).toBe(true);
		expect(first.enemy).toBeNull();
		// The opening islands are all safe (no enemies).
		expect(state.platforms.every((p) => p.enemy === null)).toBe(true);
		expect(state.recentEnemyFlags.every((f) => f === false)).toBe(true);

		expect(state.chick.onGround).toBe(true);
		expect(state.chick.lastSafePlatform).toBe(first);
		expect(state.chick.y).toBe(first.top - state.chick.r);
		expect(effects.setScore).toHaveBeenCalledWith(0);
		expect(state.clouds).toHaveLength(6);
	});
});
