import { describe, expect, it } from 'vitest';

import { GROUND_Y, JUMP_VX, JUMP_VY } from '../../public/rabbit-race/src/constants.js';
import { generateCourse } from '../../public/rabbit-race/src/course.js';
import { hitTest, jumpVelocity, predict, step } from '../../public/rabbit-race/src/physics.js';

/** @typedef {import('../../public/rabbit-race/src/course.js').Course} Course */
/** @typedef {import('../../public/rabbit-race/src/course.js').Obstacle} Obstacle */

/**
 * A flat course with just the given obstacles.
 *
 * @param {Obstacle[]} obstacles
 * @returns {Course}
 */
function course(obstacles) {
	return { seed: 0, obstacles, spots: [], carrotSpot: 0, finishX: 4000, length: 5000 };
}

describe('jumpVelocity', () => {
	it('interpolates by charge and clamps', () => {
		expect(jumpVelocity(0, 1)).toEqual({ vx: JUMP_VX[0], vy: -JUMP_VY[0] });
		expect(jumpVelocity(1, -1)).toEqual({ vx: -JUMP_VX[1], vy: -JUMP_VY[1] });
		expect(jumpVelocity(5, 1)).toEqual(jumpVelocity(1, 1));
	});
});

describe('predict', () => {
	it('lands farther with more charge on open ground', () => {
		const c = course([]);
		const small = predict(c, 500, 0, 1, 0);
		const big = predict(c, 500, 1, 1, 0);
		expect(small.end?.ok).toBe(true);
		expect(big.end?.ok).toBe(true);
		expect(/** @type {any} */ (big.end).x).toBeGreaterThan(
			/** @type {any} */ (small.end).x + 300,
		);
		expect(predict(c, 500, 0.5, -1, 0).end?.x).toBeLessThan(500);
	});

	it('flags a hop that lands on spikes, and clears them with enough charge', () => {
		const spikes = {
			kind: /** @type {const} */ ('spikes'),
			x0: 600,
			x1: 690,
			h: 0,
			period: 0,
			phase: 0,
		};
		const c = course([spikes]);
		expect(predict(c, 540, 0, 1, 0).end?.ok).toBe(false);
		const clear = predict(c, 540, 0.6, 1, 0).end;
		expect(clear?.ok).toBe(true);
		expect(clear?.x).toBeGreaterThan(690);
	});

	it('falls into a water pit', () => {
		const water = {
			kind: /** @type {const} */ ('water'),
			x0: 600,
			x1: 900,
			h: 0,
			period: 0,
			phase: 0,
		};
		const c = course([water]);
		const p = predict(c, 560, 0.3, 1, 0);
		expect(p.end?.ok).toBe(false);
		expect(p.end?.y).toBeGreaterThan(GROUND_Y);
		expect(hitTest(c, 750, GROUND_Y + 40, 0)).toBe(0);
	});

	it('times smashers: the same hop is fine while it is up and a bonk while it slams', () => {
		const smasher = {
			kind: /** @type {const} */ ('smasher'),
			x0: 600,
			x1: 664,
			h: 0,
			period: 3000,
			phase: 0,
		};
		const c = course([smasher]);
		expect(predict(c, 560, 0.15, 1, 0).end?.ok).toBe(true);
		expect(predict(c, 560, 0.15, 1, 1300).end?.ok).toBe(false);
	});
});

describe('step', () => {
	it('lands a falling body on the grass and stops it', () => {
		const c = generateCourse(1);
		const body = { x: 200, y: GROUND_Y - 50, vx: 100, vy: 0, grounded: false };
		let ev = 'none';
		for (let i = 0; i < 200 && ev !== 'land'; i++) ev = step(c, body, i * 8);
		expect(ev).toBe('land');
		expect(body).toMatchObject({ y: GROUND_Y, vx: 0, vy: 0, grounded: true });
	});
});
