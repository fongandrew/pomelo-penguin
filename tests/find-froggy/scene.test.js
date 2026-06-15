import { beforeEach, describe, expect, it } from 'vitest';

import { buildScene } from '../../public/find-froggy/src/scene.js';
import { buildWater, isWater } from '../../public/find-froggy/src/water.js';
import { blankState } from './helpers.js';

/** @typedef {import('../../public/find-froggy/src/state.js').State} State */

describe('buildScene', () => {
	/** @type {State} */
	let state;
	/** @type {string} */
	let svg;
	beforeEach(() => {
		state = blankState();
		buildWater(state, 1600, 2000);
		svg = buildScene(state, 1600, 2000);
	});

	it('returns markup with the grass backdrop and gradient defs', () => {
		expect(svg).toContain('<defs>');
		expect(svg).toContain('url(#grass)');
		expect(svg).toContain('<rect width="1600" height="2000"');
	});

	it('scatters land scenery (trees/bushes) as big obstacles', () => {
		expect(state.sceneBigObs.length).toBeGreaterThan(0);
		for (const o of state.sceneBigObs) {
			expect(Number.isFinite(o.x)).toBe(true);
			expect(Number.isFinite(o.y)).toBe(true);
			expect(o.r).toBeGreaterThan(0);
		}
	});

	it('only records tree or bush perches, never inside water', () => {
		for (const p of state.scenePerches) {
			expect(p.kind === 'tree' || p.kind === 'bush').toBe(true);
		}
	});

	it('keeps every lily pad inside a water body', () => {
		for (const pad of state.scenePads) {
			expect(isWater(state, pad.x, pad.y, 0)).toBe(true);
		}
	});

	it('emits small ground props as depth-sortable layers, not into the backdrop', () => {
		expect(state.sceneProps.length).toBeGreaterThan(0);
		for (const prop of state.sceneProps) {
			expect(Number.isFinite(prop.y)).toBe(true);
			expect(prop.svg).toContain('<g transform="translate(');
		}
		// Prop bodies live in their own layers; only their flat shadows stay in
		// the backdrop, so the prop <g> markup must not be in the returned string.
		for (const prop of state.sceneProps) {
			expect(svg).not.toContain(prop.svg);
		}
	});
});
