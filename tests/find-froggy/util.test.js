import { afterEach, describe, expect, it, vi } from 'vitest';

import { clamp, pick, rnd, shuffle } from '../../public/find-froggy/src/util.js';

afterEach(() => {
	vi.restoreAllMocks();
});

describe('clamp', () => {
	it('passes values already inside the range through', () => {
		expect(clamp(5, 0, 10)).toBe(5);
	});
	it('clamps to the bounds', () => {
		expect(clamp(-3, 0, 10)).toBe(0);
		expect(clamp(42, 0, 10)).toBe(10);
	});
});

describe('rnd', () => {
	it('returns the low bound when Math.random is 0', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0);
		expect(rnd(4, 9)).toBe(4);
	});
	it('approaches the high bound as Math.random approaches 1', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0.5);
		expect(rnd(4, 9)).toBe(6.5);
	});
	it('stays within [a, b) across many samples', () => {
		for (let i = 0; i < 1000; i++) {
			const v = rnd(-2, 5);
			expect(v).toBeGreaterThanOrEqual(-2);
			expect(v).toBeLessThan(5);
		}
	});
});

describe('pick', () => {
	it('picks the first element when Math.random is 0', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0);
		expect(pick(['a', 'b', 'c'])).toBe('a');
	});
	it('picks the last element as Math.random approaches 1', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0.999);
		expect(pick(['a', 'b', 'c'])).toBe('c');
	});
});

describe('shuffle', () => {
	it('shuffles in place and returns the same array reference', () => {
		const a = [1, 2, 3, 4, 5];
		expect(shuffle(a)).toBe(a);
	});
	it('preserves the multiset of elements', () => {
		const a = [1, 2, 3, 4, 5, 6, 7, 8];
		const copy = a.slice();
		shuffle(a);
		expect([...a].sort((x, y) => x - y)).toEqual(copy);
	});
});
