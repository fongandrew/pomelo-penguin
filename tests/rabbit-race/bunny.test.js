import { describe, expect, it } from 'vitest';

import {
	drawBunny,
	OUTFIT_IDS,
	parseLook,
	RABBIT_IDS,
	rivalLook,
	shade,
} from '../../public/rabbit-race/src/bunny.js';
import { draw } from '../../public/rabbit-race/src/render.js';
import { formatTime } from '../../public/rabbit-race/src/ui.js';
import { raceState, stubCtx } from './helpers.js';

describe('looks', () => {
	it('parses only known rabbit types and outfits', () => {
		expect(parseLook({ type: 'lop', outfit: 'cape' })).toEqual({ type: 'lop', outfit: 'cape' });
		expect(parseLook({ type: 'dragon', outfit: 'cape' })).toBeNull();
		expect(parseLook({ type: 'lop' })).toBeNull();
		expect(parseLook('lop')).toBeNull();
		expect(parseLook(null)).toBeNull();
	});

	it("dresses the rival as a different rabbit than the player's", () => {
		for (let i = 0; i < 20; i++) {
			const r = rivalLook({ type: 'snow', outfit: 'tee' }, () => i / 20);
			expect(r.type).not.toBe('snow');
			expect(r.outfit).not.toBe('none');
		}
	});

	it('draws every rabbit in every outfit and pose', () => {
		const { ctx, calls } = stubCtx();
		for (const type of RABBIT_IDS) {
			for (const outfit of OUTFIT_IDS) {
				drawBunny(
					ctx,
					0,
					0,
					{ type, outfit },
					{ crouch: 0.5, air: true, vy: -300, hurt: true },
				);
			}
		}
		expect(calls.length).toBeGreaterThan(100);
	});

	it('shades colours lighter and darker', () => {
		expect(shade('#808080', 0)).toBe('#808080');
		expect(shade('#808080', -1)).toBe('#000000');
		expect(shade('#808080', 1)).toBe('#ffffff');
	});
});

describe('render', () => {
	it('draws a race frame headless', () => {
		const { state } = raceState('rival');
		const me = /** @type {any} */ (state.runners[0]);
		me.charge = { dir: 1, c: 0.5, cancel: false, target: NaN, aim: false };
		state.carrot = { at: 'held', x: 0, holder: 1, guard: 0 };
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
