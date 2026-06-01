import { describe, expect, it } from 'vitest';

import {
	sharkFacing,
	sharkSeesLobster,
	tileToPixelCenter,
} from '../../public/cheese-quest/src/render.js';
import { TILE_SIZE } from '../../public/cheese-quest/src/world.js';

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

	describe('sharkFacing', () => {
		it('maps patrol direction to a facing, art-default left when boxed in', () => {
			expect(sharkFacing(/** @type {any} */ ({ dirDx: -1, dirDy: 0 }))).toBe('left');
			expect(sharkFacing(/** @type {any} */ ({ dirDx: 1, dirDy: 0 }))).toBe('right');
			expect(sharkFacing(/** @type {any} */ ({ dirDx: 0, dirDy: -1 }))).toBe('up');
			expect(sharkFacing(/** @type {any} */ ({ dirDx: 0, dirDy: 1 }))).toBe('down');
			expect(sharkFacing(/** @type {any} */ ({ dirDx: 0, dirDy: 0 }))).toBe('left');
		});
	});

	describe('sharkSeesLobster', () => {
		// 5x5 open room, walls only on the perimeter, one door on the right edge.
		const W = 5;
		const H = 5;
		/** @returns {any} */
		function room() {
			const tiles = Array.from({ length: H }, (_, y) =>
				Array.from({ length: W }, (_, x) =>
					x === 0 || y === 0 || x === W - 1 || y === H - 1 ? 1 : 0,
				),
			);
			return { w: W, h: H, tiles, doors: [{ x: W - 1, y: 2 }] };
		}
		/** @param {number} x @param {number} y @param {any} r @returns {any} */
		function state(x, y, r = room()) {
			return { currentRoom: r, lobster: { tileX: x, tileY: y } };
		}
		/** @param {number} tileX @param {number} tileY @param {number} dx @param {number} dy @returns {any} */
		function shark(tileX, tileY, dx, dy) {
			return { tileX, tileY, dirDx: dx, dirDy: dy };
		}

		it('sees the lobster straight ahead with a clear path', () => {
			expect(sharkSeesLobster(state(3, 2), shark(1, 2, 1, 0))).toBe(true);
		});

		it('does not see a lobster behind it', () => {
			expect(sharkSeesLobster(state(1, 2), shark(3, 2, 1, 0))).toBe(false);
		});

		it('does not see a lobster off the facing axis', () => {
			expect(sharkSeesLobster(state(2, 3), shark(2, 1, 1, 0))).toBe(false);
		});

		it('vertical line of sight works too', () => {
			expect(sharkSeesLobster(state(2, 3), shark(2, 1, 0, 1))).toBe(true);
		});

		it('walls block sight', () => {
			const r = room();
			r.tiles[2][2] = 1; // wall between shark at x=1 and lobster at x=3
			expect(sharkSeesLobster(state(3, 2, r), shark(1, 2, 1, 0))).toBe(false);
		});

		it('doors block sight', () => {
			// Shark at (2,2) facing right; door sits at (4,2) on the edge, lobster
			// would be beyond it — sight stops at the door.
			const r = room();
			r.doors = [{ x: 3, y: 2 }];
			expect(sharkSeesLobster(state(4, 2, r), shark(1, 2, 1, 0))).toBe(false);
		});

		it('a boxed-in shark (no direction) sees nothing', () => {
			expect(sharkSeesLobster(state(1, 2), shark(1, 1, 0, 0))).toBe(false);
		});
	});

	// `draw()` is verified end-to-end by the Playwright spec at
	// tests/e2e/cheese-quest-render.spec.js — jsdom doesn't ship with a canvas
	// 2d backend, so the only options here would be to add `canvas` (a heavy
	// native dep) or to mock the context. Playwright running in real chromium
	// catches the failure modes that mattered (throws, missing tiles, etc).
});
