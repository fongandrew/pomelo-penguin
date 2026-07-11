import { describe, expect, it } from 'vitest';

import { ANIMALS } from '../../public/duck-boat/src/constants.js';
import { CRITTER_SPECS, drawCritter, drawDuckIcon } from '../../public/duck-boat/src/critters.js';
import { stubCtx } from './helpers.js';

describe('critter specs', () => {
	it('covers every animal in the cast (no emoji fallbacks)', () => {
		for (const a of ANIMALS) {
			expect(CRITTER_SPECS[a.id], `missing critter spec for ${a.id}`).toBeTruthy();
		}
	});

	it('every spec has a body, belly, ears and tail style', () => {
		for (const [id, spec] of Object.entries(CRITTER_SPECS)) {
			expect(spec.body, id).toMatch(/^#/);
			expect(spec.belly, id).toMatch(/^#/);
			expect(spec.ears, id).toBeTruthy();
			expect(spec.tail, id).toBeTruthy();
		}
	});
});

describe('drawCritter', () => {
	it('draws every species without throwing, balanced save/restore', () => {
		for (const a of ANIMALS) {
			const { ctx, calls } = stubCtx();
			drawCritter(ctx, a.id, 0, 0, 1);
			expect(calls.filter((c) => c === 'save').length).toBe(
				calls.filter((c) => c === 'restore').length,
			);
			expect(calls).toContain('fill'); // something was actually painted
		}
	});

	it('supports flipping and disabling the shadow', () => {
		const { ctx, calls } = stubCtx();
		drawCritter(ctx, 'dog', 10, 20, 0.5, -1, false);
		expect(calls).toContain('scale');
		// shadow off → first painted shape is not the shadow ellipse+fill pair
		expect(calls.indexOf('fill')).toBeGreaterThan(calls.indexOf('scale'));
	});
});

describe('drawDuckIcon', () => {
	it('draws without throwing', () => {
		const { ctx, calls } = stubCtx();
		drawDuckIcon(ctx, 0, 0, 1);
		expect(calls).toContain('fill');
	});
});
