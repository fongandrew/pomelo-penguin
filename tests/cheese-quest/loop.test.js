import { describe, expect, it, vi } from 'vitest';

import { defaultTick, shouldTick, startLoop } from '../../public/cheese-quest/src/loop.js';
import { createInitialState } from '../../public/cheese-quest/src/world.js';

describe('loop', () => {
	describe('shouldTick', () => {
		it('fires when elapsed >= tickMs', () => {
			expect(shouldTick(200, 0, 200)).toBe(true);
			expect(shouldTick(199, 0, 200)).toBe(false);
			expect(shouldTick(1000, 800, 200)).toBe(true);
			expect(shouldTick(1000, 801, 200)).toBe(false);
		});

		it('always fires on a fresh lastTick=0 once `now` exceeds tickMs', () => {
			expect(shouldTick(5000, 0, 200)).toBe(true);
		});
	});

	describe('defaultTick', () => {
		it('increments tickCount', () => {
			const s = createInitialState();
			expect(s.tickCount).toBe(0);
			defaultTick(s, 0);
			defaultTick(s, 200);
			defaultTick(s, 400);
			expect(s.tickCount).toBe(3);
		});
	});

	describe('startLoop', () => {
		// Drives RAF manually by stubbing `requestAnimationFrame`. Each call to
		// `flushFrame(now)` triggers exactly one frame at the given timestamp.
		it('calls tick at the configured cadence and draw every frame', () => {
			/** @type {((now: number) => void) | null} */
			let pending = null;
			vi.stubGlobal(
				'requestAnimationFrame',
				/** @param {(now: number) => void} cb */
				(cb) => {
					pending = cb;
					return 0;
				},
			);

			/** @param {number} now */
			const flushFrame = (now) => {
				const cb = pending;
				pending = null;
				cb?.(now);
			};

			const s = createInitialState();
			const tick = vi.fn();
			const draw = vi.fn();
			const stop = startLoop({ state: s, tick, draw });

			flushFrame(0); // first frame: now=0, lastTick=0 → 0>=200 is false → no tick
			flushFrame(150); // 150-0=150 → no tick
			flushFrame(200); // 200-0=200 → tick
			flushFrame(350); // 350-200=150 → no tick
			flushFrame(400); // 400-200=200 → tick

			expect(tick).toHaveBeenCalledTimes(2);
			expect(draw).toHaveBeenCalledTimes(5);

			stop();
			vi.unstubAllGlobals();
		});

		it('skips tick while paused but keeps drawing', () => {
			/** @type {((now: number) => void) | null} */
			let pending = null;
			vi.stubGlobal(
				'requestAnimationFrame',
				/** @param {(now: number) => void} cb */
				(cb) => {
					pending = cb;
					return 0;
				},
			);
			/** @param {number} now */
			const flushFrame = (now) => {
				const cb = pending;
				pending = null;
				cb?.(now);
			};

			const s = createInitialState();
			s.paused = true;
			const tick = vi.fn();
			const draw = vi.fn();
			const stop = startLoop({ state: s, tick, draw });

			flushFrame(0);
			flushFrame(500);
			flushFrame(1000);

			expect(tick).not.toHaveBeenCalled();
			expect(draw).toHaveBeenCalledTimes(3);

			s.paused = false;
			flushFrame(1500);
			expect(tick).toHaveBeenCalledTimes(1);

			stop();
			vi.unstubAllGlobals();
		});

		it('stop() halts the loop', () => {
			/** @type {((now: number) => void) | null} */
			let pending = null;
			vi.stubGlobal(
				'requestAnimationFrame',
				/** @param {(now: number) => void} cb */
				(cb) => {
					pending = cb;
					return 0;
				},
			);
			/** @param {number} now */
			const flushFrame = (now) => {
				const cb = pending;
				pending = null;
				cb?.(now);
			};

			const s = createInitialState();
			const tick = vi.fn();
			const draw = vi.fn();
			const stop = startLoop({ state: s, tick, draw });

			flushFrame(0);
			stop();
			flushFrame(500);
			flushFrame(1000);

			// After stop, draw shouldn't be called again. (The stopped frame returns
			// before draw, so the only draw was the first frame at now=0.)
			expect(draw).toHaveBeenCalledTimes(1);
			expect(tick).not.toHaveBeenCalled();

			vi.unstubAllGlobals();
		});
	});
});
