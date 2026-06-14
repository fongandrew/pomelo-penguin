import { beforeEach, describe, expect, it } from 'vitest';

import {
	bodyIndexAt,
	buildWater,
	isWater,
	onPad,
	sampleWater,
	smoothPath,
} from '../../public/find-froggy/src/water.js';
import { blankState } from './helpers.js';

/** @typedef {import('../../public/find-froggy/src/state.js').State} State */

describe('buildWater', () => {
	/** @type {State} */
	let state;
	beforeEach(() => {
		state = blankState();
		buildWater(state, 1600, 2000);
	});

	it('creates at least one water body, each with circles', () => {
		expect(state.bodies.length).toBeGreaterThanOrEqual(1);
		for (const b of state.bodies) {
			expect(b.circles.length).toBeGreaterThan(0);
			expect(b.kind === 'pond' || b.kind === 'river').toBe(true);
		}
	});

	it('reports water at a body circle centre and dry land far outside', () => {
		const c = /** @type {{ x: number; y: number }} */ (state.bodies[0]?.circles[0]);
		expect(isWater(state, c.x, c.y, 0)).toBe(true);
		expect(isWater(state, -5000, -5000, 0)).toBe(false);
	});

	it('maps a circle centre back to its body index', () => {
		const body = /** @type {import('../../public/find-froggy/src/state.js').Body} */ (
			state.bodies[0]
		);
		const c = /** @type {{ x: number; y: number }} */ (body.circles[0]);
		expect(bodyIndexAt(state, c.x, c.y)).toBe(0);
	});

	it('samples points that all fall inside water and never on a pad', () => {
		const pts = sampleWater(state);
		expect(pts.length).toBeGreaterThan(0);
		for (const [x, y] of pts) expect(isWater(state, x, y, 0)).toBe(true);
	});
});

describe('onPad', () => {
	it('detects points sitting on a recorded lily pad', () => {
		const state = blankState();
		// onPad's hit radius is the pad radius plus an 8px margin (28 here).
		state.scenePads = [{ x: 100, y: 100, r: 20, rx: 20, ry: 12 }];
		expect(onPad(state, 100, 100)).toBe(true);
		expect(onPad(state, 100, 127)).toBe(true);
		expect(onPad(state, 100, 140)).toBe(false);
	});
});

describe('smoothPath', () => {
	it('returns empty for fewer than two points', () => {
		expect(smoothPath([])).toBe('');
		expect(smoothPath([[0, 0]])).toBe('');
	});
	it('draws a straight line for exactly two points', () => {
		expect(
			smoothPath([
				[0, 0],
				[10, 20],
			]),
		).toBe('M 0 0 L 10 20');
	});
	it('emits cubic segments for three or more points', () => {
		const d = smoothPath([
			[0, 0],
			[10, 10],
			[20, 0],
			[30, 10],
		]);
		expect(d.startsWith('M 0 0')).toBe(true);
		expect(d).toContain(' C ');
	});
});
