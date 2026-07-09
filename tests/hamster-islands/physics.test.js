import Matter from 'matter-js';
import { describe, expect, it } from 'vitest';

import { WATER_Y, WAVE_SIGMA } from '../../public/hamster-islands/src/constants.js';
import { spawnItem } from '../../public/hamster-islands/src/items.js';
import { LEVELS } from '../../public/hamster-islands/src/levels.js';
import {
	applyBuoyancy,
	onIce,
	sheltered,
	waterYAt,
	waveCrestX,
} from '../../public/hamster-islands/src/physics.js';
import { makeWorld } from './helpers.js';

/** @typedef {import('../../public/hamster-islands/src/matter.js').GameBody} GameBody */
/** @typedef {import('../../public/hamster-islands/src/levels.js').Level} Level */

const FLAT = /** @type {Level} */ (LEVELS[0]); // Atlantic: waves null
const WAVY = /** @type {Level} */ (LEVELS[2]); // Southern: rolling waves

/**
 * A minimal bounds-only body stub for sheltered().
 *
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 * @returns {Pick<GameBody, 'bounds'>}
 */
const box = (x0, y0, x1, y1) => ({ bounds: { min: { x: x0, y: y0 }, max: { x: x1, y: y1 } } });

describe('waterYAt', () => {
	it('is flat WATER_Y everywhere when the level has no waves', () => {
		for (const x of [0, 500, 2000, FLAT.worldW]) {
			expect(waterYAt(FLAT, 0, x)).toBe(WATER_Y);
			expect(waterYAt(FLAT, 12345, x)).toBe(WATER_Y);
		}
	});

	it('raises the surface by the wave height at the crest', () => {
		const waves = /** @type {NonNullable<Level['waves']>} */ (WAVY.waves);
		const crest = /** @type {number} */ (waveCrestX(WAVY, 5000));
		expect(waterYAt(WAVY, 5000, crest)).toBeCloseTo(WATER_Y - waves.height, 5);
	});

	it('decays back to WATER_Y far from the crest', () => {
		const crest = /** @type {number} */ (waveCrestX(WAVY, 5000));
		const far = waterYAt(WAVY, 5000, crest + WAVE_SIGMA * 6);
		expect(far).toBeCloseTo(WATER_Y, 3);
	});
});

describe('waveCrestX', () => {
	it('is null without waves', () => {
		expect(waveCrestX(FLAT, 1000)).toBeNull();
	});

	it('sweeps west to east over time', () => {
		let prev = /** @type {number} */ (waveCrestX(WAVY, 0));
		for (let t = 1000; t <= 10000; t += 1000) {
			const x = /** @type {number} */ (waveCrestX(WAVY, t));
			expect(x).toBeGreaterThan(prev);
			prev = x;
		}
	});

	it('rests (calm sea) between sweeps, then starts over from the west', () => {
		const waves = /** @type {NonNullable<Level['waves']>} */ (WAVY.waves);
		const span = WAVY.worldW + 1200;
		const travel = span / waves.speed;
		const late = /** @type {number} */ (waveCrestX(WAVY, travel - 100));
		expect(late).toBeGreaterThan(WAVY.worldW);
		// During the rest window there is no crest at all — flat water.
		expect(waveCrestX(WAVY, travel + 100)).toBeNull();
		expect(waveCrestX(WAVY, travel + waves.rest - 100)).toBeNull();
		expect(waterYAt(WAVY, travel + 100, WAVY.worldW / 2)).toBe(WATER_Y);
		// Next cycle re-enters from the west lead-in.
		const next = /** @type {number} */ (waveCrestX(WAVY, travel + waves.rest + 100));
		expect(next).toBeLessThan(0);
	});
});

describe('sheltered', () => {
	const ham = { x: 500, y: 350 };

	it('is blocked by a tall body just upwind', () => {
		// Wind blows west (dir -1), so upwind is east of the hamster.
		expect(sheltered([box(540, 300, 580, 380)], ham, -1)).toBe(true);
		// Mirrored for an east-blowing wind.
		expect(sheltered([box(420, 300, 460, 380)], ham, 1)).toBe(true);
	});

	it('ignores a body downwind of the hamster', () => {
		expect(sheltered([box(420, 300, 460, 380)], ham, -1)).toBe(false);
	});

	it('ignores a body too short to cover his head', () => {
		expect(sheltered([box(540, 345, 580, 380)], ham, -1)).toBe(false);
	});

	it('ignores a tall body beyond shelter range', () => {
		expect(sheltered([box(840, 300, 880, 380)], ham, -1)).toBe(false);
	});
});

describe('onIce', () => {
	it('reports ice only when some touched body is icy', () => {
		const icy = /** @type {GameBody} */ (/** @type {unknown} */ ({ gIce: true }));
		const wood = /** @type {GameBody} */ (/** @type {unknown} */ ({}));
		expect(onIce(new Set())).toBe(false);
		expect(onIce(new Set([wood]))).toBe(false);
		expect(onIce(new Set([wood, icy]))).toBe(true);
	});
});

describe('applyBuoyancy', () => {
	it('settles a dropped plank floating near the surface', () => {
		const { state } = makeWorld(0);
		const engine = /** @type {import('matter-js').Engine} */ (state.engine);
		const plank = spawnItem(engine.world, 'plank', 350, WATER_Y - 8);
		for (let i = 0; i < 300; i++) {
			applyBuoyancy(state);
			Matter.Engine.update(engine, 16.666);
		}
		expect(plank.position.y).toBeGreaterThan(WATER_Y - 30);
		expect(plank.position.y).toBeLessThan(WATER_Y + 30);
		expect(Math.abs(plank.velocity.y)).toBeLessThan(0.5);
		expect(Math.abs(plank.angle)).toBeLessThan(0.1);
	});
});
