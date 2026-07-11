import { describe, expect, it, vi } from 'vitest';

import {
	clamp,
	closestOnSeg,
	dist2,
	lerp,
	pick,
	projX,
	projY,
	rand,
	randi,
	shuffle,
	unproj,
} from '../../public/duck-boat/src/util.js';

describe('math helpers', () => {
	it('clamp bounds values', () => {
		expect(clamp(5, 0, 10)).toBe(5);
		expect(clamp(-1, 0, 10)).toBe(0);
		expect(clamp(11, 0, 10)).toBe(10);
	});

	it('lerp interpolates', () => {
		expect(lerp(0, 10, 0.5)).toBe(5);
		expect(lerp(2, 4, 0)).toBe(2);
		expect(lerp(2, 4, 1)).toBe(4);
	});

	it('dist2 is the squared distance', () => {
		expect(dist2(0, 0, 3, 4)).toBe(25);
	});

	it('rand/randi respect their ranges', () => {
		const spy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
		expect(rand(0, 10)).toBe(5);
		expect(randi(0, 9)).toBe(5);
		spy.mockRestore();
	});

	it('pick selects by random index', () => {
		const spy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
		expect(pick(['a', 'b', 'c'])).toBe('c');
		spy.mockRestore();
	});

	it('shuffle permutes in place deterministically under a spied RNG', () => {
		const spy = vi.spyOn(Math, 'random').mockReturnValue(0);
		const arr = [1, 2, 3, 4];
		const out = shuffle(arr);
		expect(out).toBe(arr);
		// j is always 0: each pass swaps the current element with the front.
		expect(arr).toEqual([2, 3, 4, 1]);
		spy.mockRestore();
	});
});

describe('closestOnSeg', () => {
	it('projects onto the segment interior', () => {
		const c = closestOnSeg(5, 5, 0, 0, 10, 0);
		expect(c.x).toBe(5);
		expect(c.y).toBe(0);
		expect(c.t).toBe(0.5);
		expect(c.d).toBe(5);
	});

	it('clamps to the endpoints', () => {
		const c = closestOnSeg(-3, 0, 0, 0, 10, 0);
		expect(c.x).toBe(0);
		expect(c.t).toBe(0);
		expect(c.d).toBe(3);
	});
});

describe('isometric projection', () => {
	it('unproj inverts proj for deltas', () => {
		const x = 12.5,
			y = -7.25;
		const w = unproj(projX(x, y), projY(x, y));
		expect(w.x).toBeCloseTo(x);
		expect(w.y).toBeCloseTo(y);
	});
});
