import { describe, expect, it } from 'vitest';

import {
	farColor,
	hexToHsl,
	hslToHex,
	nearMiss,
	shade,
	waterRGB,
} from '../../public/find-froggy/src/color.js';

const HEX = /^#[0-9a-f]{6}$/;

/** @param {string} hex @returns {[number, number, number]} */
function rgb(hex) {
	return [
		parseInt(hex.slice(1, 3), 16),
		parseInt(hex.slice(3, 5), 16),
		parseInt(hex.slice(5, 7), 16),
	];
}

describe('hexToHsl', () => {
	it('decodes pure red', () => {
		expect(hexToHsl('#ff0000')).toEqual([0, 1, 0.5]);
	});
	it('decodes greys with zero saturation', () => {
		const [, s] = hexToHsl('#808080');
		expect(s).toBe(0);
	});
});

describe('hslToHex / hexToHsl round-trip', () => {
	for (const hex of ['#7ddc4a', '#3a6bd0', '#ffb300', '#102030']) {
		it(`survives a round-trip for ${hex}`, () => {
			const back = hslToHex(...hexToHsl(hex));
			const [r1, g1, b1] = rgb(hex);
			const [r2, g2, b2] = rgb(back);
			expect(Math.abs(r1 - r2)).toBeLessThanOrEqual(1);
			expect(Math.abs(g1 - g2)).toBeLessThanOrEqual(1);
			expect(Math.abs(b1 - b2)).toBeLessThanOrEqual(1);
		});
	}
});

describe('shade', () => {
	it('is the identity at amount 0', () => {
		expect(shade('#808080', 0)).toBe('#808080');
	});
	it('drives toward white for positive amounts', () => {
		expect(shade('#000000', 1)).toBe('#ffffff');
	});
	it('drives toward black for negative amounts', () => {
		expect(shade('#ffffff', -1)).toBe('#000000');
	});
});

describe('decoy colours', () => {
	it('nearMiss produces a valid hex', () => {
		for (let i = 0; i < 100; i++) expect(nearMiss(120, 0.7, 0.55)).toMatch(HEX);
	});
	it('farColor produces a valid hex', () => {
		for (let i = 0; i < 100; i++) expect(farColor(200)).toMatch(HEX);
	});
});

describe('waterRGB', () => {
	it('returns the shallow tint at depth 0', () => {
		expect(waterRGB(0)).toBe('163,224,244');
	});
	it('returns the deep tint at depth 1', () => {
		expect(waterRGB(1)).toBe('93,177,228');
	});
	it('clamps out-of-range depths', () => {
		expect(waterRGB(-5)).toBe('163,224,244');
		expect(waterRGB(5)).toBe('93,177,228');
	});
});
