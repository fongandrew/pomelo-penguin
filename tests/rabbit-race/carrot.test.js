import { describe, expect, it } from 'vitest';

import {
	canTake,
	carrotPos,
	drop,
	pickUp,
	searchSpot,
	take,
} from '../../public/rabbit-race/src/carrot.js';
import { GROUND_Y, REACH, STEAL_GUARD_MS } from '../../public/rabbit-race/src/constants.js';
import { raceState } from './helpers.js';

/**
 * @param {import('../../public/rabbit-race/src/state.js').State} state
 * @param {number} id
 * @param {number} x
 */
function put(state, id, x) {
	const r = state.runners[id];
	if (!r) throw new Error(`no runner ${id}`);
	r.x = x;
	r.y = GROUND_Y;
}

describe('searching bushes', () => {
	it('needs the runner within reach', () => {
		const { state } = raceState();
		const x = /** @type {number} */ (state.course.spots[0]);
		put(state, 0, x - REACH - 10);
		expect(searchSpot(state, 0, 0)).toBe('far');
		expect(state.spots[0]?.searched).toBe(false);
	});

	it('empty bushes stay searched; the right one hands over the carrot', () => {
		const { state } = raceState();
		put(state, 0, /** @type {number} */ (state.course.spots[0]));
		expect(searchSpot(state, 0, 0)).toBe('empty');
		expect(searchSpot(state, 0, 0)).toBe('searched');
		const k = state.course.carrotSpot;
		put(state, 0, /** @type {number} */ (state.course.spots[k]) + 40);
		expect(searchSpot(state, 0, k)).toBe('found');
		expect(state.carrot).toMatchObject({ at: 'held', holder: 0, guard: STEAL_GUARD_MS });
		expect(carrotPos(state)?.x).toBe(state.runners[0]?.x);
	});
});

describe('dropping and taking', () => {
	it('a dropped carrot can be picked up from within reach', () => {
		const { state } = raceState('rival');
		drop(state, 1000);
		expect(carrotPos(state)).toEqual({ x: 1000, y: GROUND_Y });
		put(state, 1, 1000 + REACH + 5);
		expect(pickUp(state, 1)).toBe(false);
		put(state, 1, 1000 + 30);
		expect(pickUp(state, 1)).toBe(true);
		expect(state.carrot.holder).toBe(1);
	});

	it('take works only close to the holder, after the guard runs out', () => {
		const { state } = raceState('rival');
		put(state, 0, 2000);
		put(state, 1, 2050);
		state.carrot = { at: 'held', x: 2050, holder: 1, guard: 500 };
		expect(canTake(state, 0)).toBe(false);
		state.carrot.guard = 0;
		expect(canTake(state, 1)).toBe(false);
		expect(take(state, 0)).toBe(true);
		expect(state.carrot.holder).toBe(0);
		// Fresh guard: no instant snatch-back.
		expect(canTake(state, 1)).toBe(false);
		state.carrot.guard = 0;
		put(state, 1, 2300);
		expect(canTake(state, 1)).toBe(false);
	});

	it("can't take from (or as) a bonked bunny", () => {
		const { state } = raceState('rival');
		put(state, 0, 2000);
		put(state, 1, 2040);
		state.carrot = { at: 'held', x: 2040, holder: 1, guard: 0 };
		/** @type {any} */ (state.runners[1]).hurtMs = 300;
		expect(canTake(state, 0)).toBe(false);
	});
});
