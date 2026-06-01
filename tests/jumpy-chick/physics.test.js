import { describe, expect, it } from 'vitest';

import { updateChick } from '../../public/jumpy-chick/src/physics.js';
import { waterY } from '../../public/jumpy-chick/src/view.js';
import { makeState, stubEffects } from './helpers.js';

/** @typedef {import('../../public/jumpy-chick/src/state.js').Platform} Platform */

/**
 * @param {Partial<Platform>} [over]
 * @returns {Platform}
 */
function platform(over = {}) {
	return { x: 100, top: 300, w: 100, scored: true, index: 1, enemy: null, ...over };
}

describe('updateChick', () => {
	it('lands the chick on a platform it is falling onto', () => {
		const state = makeState();
		const effects = stubEffects();
		const p = platform();
		state.platforms = [p];
		Object.assign(state.chick, { x: 150, y: 270, vy: 100, onGround: false });

		updateChick(state, 0.05, effects);

		expect(state.chick.onGround).toBe(true);
		expect(state.chick.lastSafePlatform).toBe(p);
		expect(state.chick.y).toBe(p.top - state.chick.r);
	});

	it('scores and pokes the HUD when the chick clears an island', () => {
		const state = makeState();
		const effects = stubEffects();
		const p = platform({ x: 0, w: 50, scored: false });
		state.platforms = [p];
		Object.assign(state.chick, { x: 100, y: 278, onGround: true });

		updateChick(state, 0.05, effects);

		expect(state.score).toBe(1);
		expect(p.scored).toBe(true);
		expect(effects.setScore).toHaveBeenCalledWith(1);
	});

	it('loses a life when the chick drops into the water', () => {
		const state = makeState();
		const effects = stubEffects();
		state.platforms = [];
		state.lives = 5;
		Object.assign(state.chick, { x: 0, y: waterY(state) + 100, vy: 0, launched: false });

		updateChick(state, 0.05, effects);

		expect(state.lives).toBe(4);
		expect(state.respawning).toBe(true);
		expect(effects.renderLives).toHaveBeenCalled();
	});
});
