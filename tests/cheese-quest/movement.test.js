import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createInputController } from '../../public/cheese-quest/src/input.js';
import {
	canChainNextMove,
	tryStartHeldMove,
	tryStartMove,
	updateSlide,
} from '../../public/cheese-quest/src/movement.js';
import { createInitialState } from '../../public/cheese-quest/src/world.js';

// Freeze the wall clock. `pressDirection` internally stamps `keyDownAt` with
// `performance.now()`, while these tests roll their own timestamps as
// `performance.now() + N`. Pinning both to one fixed, integer-valued clock keeps
// the held-duration math coherent and makes slide-boundary arithmetic exact
// (t === 1 lands precisely), instead of straddling the real, ever-advancing
// clock.
const NOW = 1_000_000;
beforeEach(() => {
	vi.spyOn(performance, 'now').mockReturnValue(NOW);
});
afterEach(() => {
	vi.restoreAllMocks();
});

/** Helper: build a fresh state + input controller, with the lobster placed at (x, y). */
function setup(x = 1, y = 1, facing = /** @type {const} */ ('right')) {
	const state = createInitialState();
	const l = state.lobster;
	l.tileX = x;
	l.tileY = y;
	l.visualX = x;
	l.visualY = y;
	l.slideFromX = x;
	l.slideFromY = y;
	l.facing = facing;
	const input = createInputController(state);
	return { state, input };
}

describe('movement', () => {
	describe('tryStartMove', () => {
		it('moves into open tile, sets sliding state, mutates tile coords', () => {
			const { state, input } = setup(1, 1);
			const ok = tryStartMove(state, input, 'right', 1000);
			expect(ok).toBe(true);
			expect(state.lobster.tileX).toBe(2);
			expect(state.lobster.tileY).toBe(1);
			expect(state.lobster.sliding).toBe(true);
			expect(state.lobster.slideFromX).toBe(1);
			expect(state.lobster.slideFromY).toBe(1);
			expect(state.lobster.slideStart).toBe(1000);
			expect(state.lobster.slideDurationMs).toBe(state.tickMs);
			expect(state.lobster.facing).toBe('right');
		});

		it('rejects move into a wall, but updates facing', () => {
			// (1,1) is open; (0,1) is wall (perimeter).
			const { state, input } = setup(1, 1, 'right');
			const ok = tryStartMove(state, input, 'left', 1000);
			expect(ok).toBe(false);
			expect(state.lobster.tileX).toBe(1);
			expect(state.lobster.tileY).toBe(1);
			expect(state.lobster.sliding).toBe(false);
			expect(state.lobster.facing).toBe('left');
		});

		it('continuous flag is true when held key probes open, false when wall', () => {
			const { state, input } = setup(1, 1, 'right');
			input.pressDirection('right');
			// Past threshold
			state.lobster.tileX = 1;
			expect(canChainNextMove(state, input, performance.now() + 200)).toBe(true);
			// Place adjacent to wall on the right (col 8 is open, 9 is wall) — at col 8 facing right, next is wall
			state.lobster.tileX = 8;
			expect(canChainNextMove(state, input, performance.now() + 200)).toBe(false);
		});
	});

	describe('updateSlide', () => {
		it('interpolates visualX between slideFromX and tileX over duration', () => {
			const { state, input } = setup(1, 1);
			tryStartMove(state, input, 'right', 1000);
			expect(state.lobster.visualX).toBe(1); // hasn't progressed yet
			updateSlide(state, input, 1000); // t=0
			expect(state.lobster.visualX).toBe(1);
			updateSlide(state, input, 1000 + state.tickMs / 2); // t=0.5
			// ease-out (continuous=false because no held key)
			expect(state.lobster.visualX).toBeGreaterThan(1.5);
			expect(state.lobster.visualX).toBeLessThan(2);
			updateSlide(state, input, 1000 + state.tickMs); // t=1
			expect(state.lobster.visualX).toBe(2);
			expect(state.lobster.sliding).toBe(false);
		});

		it('linear easing during continuous slides (no per-tile deceleration)', () => {
			const { state, input } = setup(1, 1);
			input.pressDirection('right'); // chain available → continuous
			// Force past threshold
			state.lobster.tileX = 1;
			tryStartMove(state, input, 'right', performance.now() + 200);
			expect(state.lobster.continuous).toBe(true);

			updateSlide(state, input, state.lobster.slideStart + state.lobster.slideDurationMs / 2);
			// Linear: at t=0.5, visualX === midpoint exactly
			expect(state.lobster.visualX).toBeCloseTo(1.5, 5);
		});

		it('chains immediately on slide-complete when a held direction is available', () => {
			const { state, input } = setup(1, 1);
			input.pressDirection('right');
			tryStartMove(state, input, 'right', performance.now() + 200);
			const slideEnd = state.lobster.slideStart + state.lobster.slideDurationMs;
			updateSlide(state, input, slideEnd);
			// First slide finished (1→2), next slide started immediately (2→3)
			expect(state.lobster.tileX).toBe(3);
			expect(state.lobster.sliding).toBe(true);
			expect(state.lobster.slideFromX).toBe(2);
		});
	});

	describe('tryStartHeldMove', () => {
		it('no-op while sliding', () => {
			const { state, input } = setup(1, 1);
			input.pressDirection('right');
			tryStartMove(state, input, 'right', performance.now() + 200);
			expect(state.lobster.sliding).toBe(true);
			const before = state.lobster.tileX;
			tryStartHeldMove(state, input, performance.now() + 250);
			expect(state.lobster.tileX).toBe(before); // didn't double-step
		});

		it('no-op when no direction is held past threshold', () => {
			const { state, input } = setup(1, 1);
			expect(tryStartHeldMove(state, input, performance.now())).toBe(false);
			expect(state.lobster.tileX).toBe(1);
		});
	});
});
