import { describe, expect, it } from 'vitest';

import {
	ALPHABET,
	CODE_LENGTH,
	isValidCode,
	makeCode,
	normalizeCode,
	randomCode,
} from '../../packages/netplay/src/codes.js';
import { makeRng } from '../../packages/netplay/src/rng.js';

describe('join codes', () => {
	it('excludes the characters people misread', () => {
		for (const ch of 'ILO01') expect(ALPHABET).not.toContain(ch);
	});

	it('generates valid codes of the right length', () => {
		const rng = makeRng(7);
		for (let i = 0; i < 200; i++) {
			const code = makeCode(rng);
			expect(code).toHaveLength(CODE_LENGTH);
			expect(isValidCode(code)).toBe(true);
		}
	});

	it('is deterministic for a given seed', () => {
		expect(makeCode(makeRng(42))).toBe(makeCode(makeRng(42)));
	});

	it('stays in range when the random source returns its supremum', () => {
		// Math.random() is [0,1) but a hand-rolled source can hand back 1.
		expect(isValidCode(makeCode(() => 0.999999999))).toBe(true);
		expect(isValidCode(makeCode(() => 1))).toBe(true);
	});

	it('generates valid codes from the platform CSPRNG', () => {
		for (let i = 0; i < 50; i++) expect(isValidCode(randomCode())).toBe(true);
	});
});

describe('normalizeCode', () => {
	it('upper-cases and strips separators', () => {
		expect(normalizeCode(' krt4 ')).toBe('KRT4');
		expect(normalizeCode('kr-t4')).toBe('KRT4');
	});

	it('does not guess at ambiguous characters', () => {
		// A typed 'O' has no sound target — the alphabet excludes O and 0 alike.
		// Passing it through means the join fails cleanly instead of silently
		// landing the kid in a stranger's room.
		expect(normalizeCode('KRTO')).toBe('KRTO');
		expect(isValidCode(normalizeCode('KRTO'))).toBe(false);
	});

	it('rejects codes of the wrong shape', () => {
		expect(isValidCode('ABC')).toBe(false);
		expect(isValidCode('ABCDE')).toBe(false);
		expect(isValidCode('ABC!')).toBe(false);
		expect(isValidCode('')).toBe(false);
	});
});
