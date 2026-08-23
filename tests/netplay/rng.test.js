import { describe, expect, it } from 'vitest';

import {
	intRange,
	makeRng,
	pick,
	randomSeed,
	shuffle,
	streamFor,
} from '../../packages/netplay/src/rng.js';

describe('makeRng', () => {
	it('is reproducible for a seed', () => {
		const a = makeRng(99);
		const b = makeRng(99);
		for (let i = 0; i < 100; i++) expect(a()).toBe(b());
	});

	it('produces different streams for different seeds', () => {
		expect(makeRng(1)()).not.toBe(makeRng(2)());
	});

	it('stays in [0, 1)', () => {
		const rng = makeRng(5);
		for (let i = 0; i < 10_000; i++) {
			const v = rng();
			expect(v).toBeGreaterThanOrEqual(0);
			expect(v).toBeLessThan(1);
		}
	});

	it('is roughly uniform across ten buckets', () => {
		const rng = makeRng(2024);
		const buckets = new Array(10).fill(0);
		const n = 100_000;
		for (let i = 0; i < n; i++) buckets[Math.floor(rng() * 10)]++;
		for (const count of buckets) {
			expect(count).toBeGreaterThan(n / 10 - n / 100);
			expect(count).toBeLessThan(n / 10 + n / 100);
		}
	});

	it('handles a zero seed without collapsing', () => {
		const rng = makeRng(0);
		const first = [rng(), rng(), rng()];
		expect(new Set(first).size).toBe(3);
	});
});

describe('streamFor', () => {
	it('gives independent, reproducible streams per key', () => {
		expect(streamFor(7, 1)()).toBe(streamFor(7, 1)());
		expect(streamFor(7, 1)()).not.toBe(streamFor(7, 2)());
		expect(streamFor(7, 1)()).not.toBe(streamFor(8, 1)());
	});
});

describe('helpers', () => {
	it('intRange is inclusive on both ends', () => {
		const rng = makeRng(3);
		const seen = new Set();
		for (let i = 0; i < 5000; i++) seen.add(intRange(rng, 1, 3));
		expect([...seen].sort()).toEqual([1, 2, 3]);
	});

	it('pick returns undefined for an empty list', () => {
		expect(pick(makeRng(1), [])).toBeUndefined();
	});

	it('shuffle is a permutation, and identical across clients', () => {
		const deck = Array.from({ length: 52 }, (_, i) => i);
		const a = shuffle(makeRng(11), deck);
		const b = shuffle(makeRng(11), deck);
		expect(a).toEqual(b);
		expect([...a].sort((x, y) => x - y)).toEqual(deck);
		expect(a).not.toEqual(deck);
	});

	it('shuffle does not mutate its input', () => {
		const deck = [1, 2, 3, 4, 5];
		shuffle(makeRng(1), deck);
		expect(deck).toEqual([1, 2, 3, 4, 5]);
	});

	it('randomSeed returns a usable 32-bit seed', () => {
		for (let i = 0; i < 20; i++) {
			const seed = randomSeed();
			expect(Number.isInteger(seed)).toBe(true);
			expect(seed).toBeGreaterThanOrEqual(0);
			expect(seed).toBeLessThanOrEqual(0xffffffff);
		}
	});
});
