import { describe, expect, it } from 'vitest';

import { CRAB_RIG, crabRigReady, partReady } from '../../public/jumpy-chick/src/sprites.js';

/** @typedef {import('../../public/jumpy-chick/src/sprites.js').Part} Part */

const PART_KEYS = /** @type {const} */ (['body', 'leg', 'claw']);

describe('CRAB_RIG geometry', () => {
	it('defines body, leg, and claw parts plus hip layout', () => {
		for (const key of PART_KEYS) {
			const p = CRAB_RIG[key];
			expect(p.src).toMatch(/^crab-.+\.png$/);
			expect(p.img).toBeNull();
		}
		expect(CRAB_RIG.hips).toEqual([-10, 0, 10]);
		expect(typeof CRAB_RIG.hipY).toBe('number');
	});

	it('keeps every pivot anchor inside its part box', () => {
		for (const key of PART_KEYS) {
			const p = CRAB_RIG[key];
			expect(p.w).toBeGreaterThan(0);
			expect(p.h).toBeGreaterThan(0);
			expect(p.anchorX).toBeGreaterThanOrEqual(0);
			expect(p.anchorX).toBeLessThanOrEqual(p.w);
			expect(p.anchorY).toBeGreaterThanOrEqual(0);
			expect(p.anchorY).toBeLessThanOrEqual(p.h);
		}
	});
});

describe('readiness predicates', () => {
	/**
	 * @param {Partial<HTMLImageElement> | null} img
	 * @returns {Part}
	 */
	function partWith(img) {
		return {
			src: 'crab-body.png',
			w: 36,
			h: 32,
			anchorX: 18,
			anchorY: 20,
			img: /** @type {HTMLImageElement | null} */ (img),
		};
	}

	it('partReady is false with no image, an incomplete image, or a zero-size (404) image', () => {
		expect(partReady(partWith(null))).toBe(false);
		expect(partReady(partWith({ complete: false, naturalWidth: 0 }))).toBe(false);
		expect(partReady(partWith({ complete: true, naturalWidth: 0 }))).toBe(false);
	});

	it('partReady is true only once the image is complete with a real size', () => {
		expect(partReady(partWith({ complete: true, naturalWidth: 108 }))).toBe(true);
	});

	it('crabRigReady is all-or-nothing across the three parts', () => {
		const loaded = /** @type {HTMLImageElement} */ ({ complete: true, naturalWidth: 108 });
		const rig = {
			...CRAB_RIG,
			body: { ...CRAB_RIG.body, img: loaded },
			leg: { ...CRAB_RIG.leg, img: loaded },
			claw: { ...CRAB_RIG.claw, img: /** @type {HTMLImageElement | null} */ (null) },
		};
		expect(crabRigReady(rig)).toBe(false);
		rig.claw = { ...CRAB_RIG.claw, img: loaded };
		expect(crabRigReady(rig)).toBe(true);
	});
});
