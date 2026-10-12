import { describe, expect, it } from 'vitest';

import {
	BUNNY_TALL,
	DEFAULT_LOOK,
	drawBunny,
	OUTFIT_IDS,
	parseLook,
	poseTransform,
	RABBIT_IDS,
} from '../../public/rabbit-race/src/bunny.js';
import { draw } from '../../public/rabbit-race/src/render.js';
import { formatTime } from '../../public/rabbit-race/src/ui.js';
import { raceState, stubCtx } from './helpers.js';

describe('looks', () => {
	it('parses only known rabbit types and outfits', () => {
		expect(parseLook({ type: 'brown', outfit: 'outfit5' })).toEqual({
			type: 'brown',
			outfit: 'outfit5',
		});
		expect(parseLook(DEFAULT_LOOK)).toEqual(DEFAULT_LOOK);
		// Looks saved before the hand-drawn art fall back to the default.
		expect(parseLook({ type: 'lop', outfit: 'cape' })).toBeNull();
		expect(parseLook({ type: 'brown' })).toBeNull();
		expect(parseLook('brown')).toBeNull();
		expect(parseLook(null)).toBeNull();
	});

	it('has three rabbits and six outfits plus none', () => {
		expect(RABBIT_IDS).toHaveLength(3);
		expect(OUTFIT_IDS).toHaveLength(7);
		expect(OUTFIT_IDS[0]).toBe('none');
	});

	it("doesn't draw (or throw) before the sprites have loaded", () => {
		const { ctx, calls } = stubCtx();
		for (const type of RABBIT_IDS) {
			for (const outfit of OUTFIT_IDS) drawBunny(ctx, 0, 0, { type, outfit }, { air: true });
		}
		expect(calls).not.toContain('drawImage');
	});

	it('is about as tall as the old bunny, ears included', () => {
		expect(BUNNY_TALL).toBeGreaterThan(70);
		expect(BUNNY_TALL).toBeLessThan(100);
	});
});

describe('poses', () => {
	it('squashes while charging', () => {
		const p = poseTransform({ crouch: 1 });
		expect(p.sy).toBeLessThan(0.9);
		expect(p.sx).toBeGreaterThan(1);
	});

	it('tilts nose-up rising and nose-down falling, mirrored when facing left', () => {
		const up = poseTransform({ air: true, vy: -800, facing: 1 });
		const down = poseTransform({ air: true, vy: 800, facing: 1 });
		const upLeft = poseTransform({ air: true, vy: -800, facing: -1 });
		expect(up.rot).toBeLessThan(0);
		expect(down.rot).toBeGreaterThan(0);
		expect(upLeft.rot).toBeCloseTo(-up.rot);
	});

	it('stands upright on the ground', () => {
		expect(poseTransform({ t: 1234 }).rot).toBe(0);
	});
});

describe('render', () => {
	it('draws a race frame headless', () => {
		const { state } = raceState(7, 1);
		const me = /** @type {any} */ (state.runners[0]);
		me.charge = { dir: 1, c: 0.5, cancel: false, aim: false };
		state.contest.carrot = { at: 'held', x: 0, holder: 1, since: 0 };
		const { ctx, calls } = stubCtx();
		draw(ctx, state);
		expect(calls).toContain('fillText');
	});
});

describe('formatTime', () => {
	it('formats minutes, seconds and tenths', () => {
		expect(formatTime(0)).toBe('0:00.0');
		expect(formatTime(9_420)).toBe('0:09.4');
		expect(formatTime(83_200)).toBe('1:23.2');
	});
});
