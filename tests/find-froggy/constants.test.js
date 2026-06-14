import { describe, expect, it } from 'vitest';

import { SCALE, sizeFactor } from '../../public/find-froggy/src/constants.js';

describe('sizeFactor', () => {
	it('uses a fixed factor for frogs', () => {
		expect(sizeFactor({ type: 'frog' })).toBe(0.6);
	});
	it('uses a fixed factor for penguins', () => {
		expect(sizeFactor({ type: 'penguin' })).toBe(0.92);
	});
	it('looks up the per-emoji scale for animals', () => {
		expect(sizeFactor({ type: 'animal', emoji: '🐘' })).toBe(SCALE['🐘']);
		expect(sizeFactor({ type: 'animal', emoji: '🐛' })).toBe(SCALE['🐛']);
	});
	it('falls back to 0.9 for unknown or missing emoji', () => {
		expect(sizeFactor({ type: 'animal', emoji: '❓' })).toBe(0.9);
		expect(sizeFactor({ type: 'animal' })).toBe(0.9);
	});
});
