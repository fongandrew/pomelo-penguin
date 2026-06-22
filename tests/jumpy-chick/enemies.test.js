import { describe, expect, it } from 'vitest';

import { updateEnemies } from '../../public/jumpy-chick/src/enemies.js';
import { makeState, stubEffects } from './helpers.js';

/** @typedef {import('../../public/jumpy-chick/src/state.js').Enemy} Enemy */
/** @typedef {import('../../public/jumpy-chick/src/state.js').Platform} Platform */

/**
 * @param {Enemy} enemy
 * @returns {Platform}
 */
function platformWith(enemy) {
	return { x: 120, top: 300, w: 100, scored: true, index: 1, enemy };
}

/** A cat sitting on the platform top at x=150. */
function cat() {
	return /** @type {Enemy} */ ({
		type: 'cat',
		x: 150,
		y: 300,
		w: 38,
		h: 28,
		vx: 0,
		minX: 128,
		maxX: 212,
		anim: 0,
		tailWag: 0,
	});
}

/** A crab on the same platform top. */
function crab() {
	return /** @type {Enemy} */ ({
		type: 'crab',
		x: 150,
		y: 300,
		w: 32,
		h: 22,
		vx: 40,
		minX: 128,
		maxX: 212,
		anim: 0,
	});
}

describe('updateEnemies cat-stomp sound', () => {
	it('plays a cat sound when the chick stomps a cat from above', () => {
		const state = makeState();
		const effects = stubEffects();
		state.platforms = [platformWith(cat())];
		// Falling (vy > 0) and above the cat's centre → a stomp.
		Object.assign(state.chick, { x: 150, y: 280, vy: 100, launched: false });

		updateEnemies(state, 0.016, effects);

		expect(effects.playCatStomp).toHaveBeenCalledTimes(1);
		// Stomp resolved: cat detached and tumbling, chick bounced up.
		expect(state.platforms[0]?.enemy).toBeNull();
		expect(state.dyingEnemies).toHaveLength(1);
		expect(state.chick.vy).toBeLessThan(0);
	});

	it('does not play a cat sound on a side hit', () => {
		const state = makeState();
		const effects = stubEffects();
		state.platforms = [platformWith(cat())];
		// Same column but rising (vy < 0) → a side hit, not a stomp.
		Object.assign(state.chick, { x: 150, y: 280, vy: -100, launched: false });

		updateEnemies(state, 0.016, effects);

		expect(effects.playCatStomp).not.toHaveBeenCalled();
		expect(state.chick.launched).toBe(true);
	});

	it('stays silent when the stomped enemy is a crab', () => {
		const state = makeState();
		const effects = stubEffects();
		state.platforms = [platformWith(crab())];
		Object.assign(state.chick, { x: 150, y: 280, vy: 100, launched: false });

		updateEnemies(state, 0.016, effects);

		expect(effects.playCatStomp).not.toHaveBeenCalled();
		// Still a stomp — just a silent one.
		expect(state.dyingEnemies).toHaveLength(1);
	});
});
