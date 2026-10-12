import { describe, expect, it } from 'vitest';

import {
	applyClaim,
	canPickUp,
	canSearch,
	canTake,
	carrotPos,
	cloneContest,
	freshContest,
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

const SPOT = 2;

describe('applyClaim', () => {
	it('searching the right bush hands over the carrot; others are just searched', () => {
		const c = freshContest(5);
		expect(applyClaim(c, SPOT, { type: 'search', spot: 0 }, 0, 100)).toBe(true);
		expect(c.searched[0]).toBe(true);
		expect(c.carrot.at).toBe('hidden');
		// A bush can only be searched once.
		expect(applyClaim(c, SPOT, { type: 'search', spot: 0 }, 1, 200)).toBe(false);
		expect(applyClaim(c, SPOT, { type: 'search', spot: SPOT }, 1, 300)).toBe(true);
		expect(c.carrot).toMatchObject({ at: 'held', holder: 1, since: 300 });
	});

	it('a drop needs the holder, and puts the carrot on the ground', () => {
		const c = freshContest(5);
		applyClaim(c, SPOT, { type: 'search', spot: SPOT }, 0, 0);
		expect(applyClaim(c, SPOT, { type: 'drop', x: 900 }, 1, 10)).toBe(false);
		expect(applyClaim(c, SPOT, { type: 'drop', x: 900 }, 0, 10)).toBe(true);
		expect(c.carrot).toMatchObject({ at: 'ground', x: 900, holder: -1 });
	});

	it('two bunnies grabbing the same dropped carrot: first in order wins', () => {
		const c = freshContest(5);
		c.carrot = { at: 'ground', x: 500, holder: -1, since: 0 };
		expect(applyClaim(c, SPOT, { type: 'pickup' }, 1, 50)).toBe(true);
		expect(applyClaim(c, SPOT, { type: 'pickup' }, 0, 51)).toBe(false);
		expect(c.carrot.holder).toBe(1);
	});

	it('take: only from the current holder, and not inside the guard', () => {
		const c = freshContest(5);
		applyClaim(c, SPOT, { type: 'search', spot: SPOT }, 0, 1000);
		expect(applyClaim(c, SPOT, { type: 'take', from: 0 }, 1, 1000 + STEAL_GUARD_MS - 1)).toBe(
			false,
		);
		// Naming the wrong holder (the carrot moved on) is refused.
		expect(applyClaim(c, SPOT, { type: 'take', from: 2 }, 1, 9000)).toBe(false);
		expect(applyClaim(c, SPOT, { type: 'take', from: 0 }, 1, 9000)).toBe(true);
		expect(c.carrot).toMatchObject({ holder: 1, since: 9000 });
		// Both swiping it back in the same instant: the second is now stale.
		expect(applyClaim(c, SPOT, { type: 'take', from: 1 }, 0, 9000 + STEAL_GUARD_MS)).toBe(true);
		expect(applyClaim(c, SPOT, { type: 'take', from: 1 }, 2, 9000 + STEAL_GUARD_MS)).toBe(
			false,
		);
	});

	it('finish: only the holder, and nothing changes afterwards', () => {
		const c = freshContest(5);
		applyClaim(c, SPOT, { type: 'search', spot: SPOT }, 1, 0);
		expect(applyClaim(c, SPOT, { type: 'finish' }, 0, 5)).toBe(false);
		expect(applyClaim(c, SPOT, { type: 'finish' }, 1, 5)).toBe(true);
		expect(c.winner).toBe(1);
		expect(applyClaim(c, SPOT, { type: 'drop', x: 1 }, 1, 6)).toBe(false);
	});

	it('cloneContest is deep enough to replay claims on', () => {
		const a = freshContest(3);
		const b = cloneContest(a);
		applyClaim(b, 1, { type: 'search', spot: 1 }, 0, 0);
		expect(a.searched[1]).toBe(false);
		expect(a.carrot.at).toBe('hidden');
	});
});

describe('local reach checks', () => {
	it('searching needs the bush within reach', () => {
		const { state } = raceState();
		const x = /** @type {number} */ (state.course.spots[0]);
		put(state, 0, x - REACH - 10);
		expect(canSearch(state, 0, 0)).toBe(false);
		put(state, 0, x - 20);
		expect(canSearch(state, 0, 0)).toBe(true);
	});

	it('picking up needs the dropped carrot within reach', () => {
		const { state } = raceState();
		state.contest.carrot = { at: 'ground', x: 1000, holder: -1, since: 0 };
		put(state, 0, 1000 + REACH + 5);
		expect(canPickUp(state, 0)).toBe(false);
		put(state, 0, 1030);
		expect(canPickUp(state, 0)).toBe(true);
		expect(carrotPos(state)).toEqual({ x: 1000, y: GROUND_Y });
	});

	it('take needs the holder close, after the guard', () => {
		const { state } = raceState(7, 1);
		put(state, 0, 2000);
		put(state, 1, 2050);
		state.t = 1000;
		state.contest.carrot = { at: 'held', x: 0, holder: 1, since: 500 };
		expect(canTake(state, 0)).toBe(false);
		state.t = 500 + STEAL_GUARD_MS;
		expect(canTake(state, 0)).toBe(true);
		expect(canTake(state, 1)).toBe(false);
		put(state, 1, 2300);
		expect(canTake(state, 0)).toBe(false);
		expect(carrotPos(state)).toEqual({ x: 2300, y: GROUND_Y });
	});

	it("can't take from (or as) a bonked bunny", () => {
		const { state } = raceState(7, 1);
		put(state, 0, 2000);
		put(state, 1, 2040);
		state.t = 10_000;
		state.contest.carrot = { at: 'held', x: 0, holder: 1, since: 0 };
		/** @type {any} */ (state.runners[1]).hurtMs = 300;
		expect(canTake(state, 0)).toBe(false);
	});
});
