import { describe, expect, it } from 'vitest';

import { tileToPixelCenter } from '../public/cheese-quest/src/render.js';
import { TILE_SIZE } from '../public/cheese-quest/src/world.js';

describe('render', () => {
	describe('tileToPixelCenter', () => {
		it('returns the pixel center of a tile', () => {
			expect(tileToPixelCenter(0)).toBe(TILE_SIZE / 2);
			expect(tileToPixelCenter(1)).toBe(TILE_SIZE * 1.5);
			expect(tileToPixelCenter(9)).toBe(TILE_SIZE * 9.5);
		});

		it('matches the master spec 64px tile size', () => {
			expect(tileToPixelCenter(5)).toBe(64 * 5.5);
		});
	});

	// `draw()` is verified end-to-end by the Playwright spec at
	// tests/e2e/cheese-quest-render.spec.js — jsdom doesn't ship with a canvas
	// 2d backend, so the only options here would be to add `canvas` (a heavy
	// native dep) or to mock the context. Playwright running in real chromium
	// catches the failure modes that mattered (throws, missing tiles, etc).
});
