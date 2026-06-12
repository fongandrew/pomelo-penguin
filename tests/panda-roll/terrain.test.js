import { describe, expect, it } from 'vitest';

import { heightAt, normalAt, surfaceAt } from '../../public/panda-roll/src/terrain.js';
import { makeCourse, makeFlatCourse } from './helpers.js';

describe('heightAt', () => {
	it('trends downhill along +z at the base slope', () => {
		const c = makeCourse({ drop: 60, length: 400 });
		expect(heightAt(c, 0, 0)).toBeCloseTo(0);
		expect(heightAt(c, 0, 200)).toBeCloseTo(-30);
		expect(heightAt(c, 0, 400)).toBeCloseTo(-60);
	});

	it('adds waves on top of the slope', () => {
		const c = makeFlatCourse({ waves: [{ amp: 2, len: 100, phase: 0 }] });
		expect(heightAt(c, 0, 25)).toBeCloseTo(2); // sin peak at quarter wavelength
		expect(heightAt(c, 0, 75)).toBeCloseTo(-2);
	});

	it('raises a gaussian bump and digs a negative one (ditch)', () => {
		const bump = makeFlatCourse({
			features: [{ type: 'bump', x: 0, z: 100, rx: 4, rz: 4, h: 3 }],
		});
		expect(heightAt(bump, 0, 100)).toBeCloseTo(3);
		expect(heightAt(bump, 0, 130)).toBeCloseTo(0, 3);

		const pit = makeFlatCourse({
			features: [{ type: 'bump', x: 0, z: 100, rx: 4, rz: 4, h: -3 }],
		});
		expect(heightAt(pit, 0, 100)).toBeCloseTo(-3);
	});

	it('ramps rise to a cliff lip and end abruptly', () => {
		const c = makeFlatCourse({
			features: [{ type: 'ramp', x: 0, z: 100, w: 8, len: 16, h: 5 }],
		});
		expect(heightAt(c, 0, 100)).toBeCloseTo(0);
		expect(heightAt(c, 0, 116)).toBeCloseTo(5); // top of the lip
		expect(heightAt(c, 0, 116.5)).toBeCloseTo(0); // past the cliff
		expect(heightAt(c, 6, 110)).toBeCloseTo(0); // outside the ramp width
	});

	it('ridges only exist between z0 and z1', () => {
		const c = makeFlatCourse({
			features: [{ type: 'ridge', x: 0, z0: 100, z1: 200, w: 3, h: 4 }],
		});
		expect(heightAt(c, 0, 150)).toBeCloseTo(4);
		expect(heightAt(c, 0, 90)).toBeCloseTo(0);
		expect(heightAt(c, 0, 210)).toBeCloseTo(0);
		// fades near the ends
		expect(heightAt(c, 0, 101)).toBeLessThan(2);
	});

	it('curls the valley edges upward', () => {
		const c = makeFlatCourse();
		expect(heightAt(c, 0, 50)).toBeCloseTo(0);
		expect(heightAt(c, 12, 50)).toBeGreaterThan(0.5);
		expect(heightAt(c, -12, 50)).toBeCloseTo(heightAt(c, 12, 50));
	});
});

describe('normalAt', () => {
	it('is straight up on flat ground', () => {
		const n = normalAt(makeFlatCourse(), 0, 50);
		expect(n.x).toBeCloseTo(0);
		expect(n.y).toBeCloseTo(1);
		expect(n.z).toBeCloseTo(0);
	});

	it('tilts forward (+z) on a downhill slope and is unit length', () => {
		const n = normalAt(makeCourse({ drop: 60, length: 400 }), 0, 50);
		expect(n.z).toBeGreaterThan(0.1);
		expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1);
	});
});

describe('surfaceAt', () => {
	it('defaults to grass and honors zones, last zone winning', () => {
		const c = makeFlatCourse({
			zones: [
				{ x0: -5, x1: 5, z0: 100, z1: 200, surface: 'ice' },
				{ x0: -2, x1: 2, z0: 150, z1: 160, surface: 'mud' },
			],
		});
		expect(surfaceAt(c, 0, 50).id).toBe('grass');
		expect(surfaceAt(c, 0, 120).id).toBe('ice');
		expect(surfaceAt(c, 0, 155).id).toBe('mud'); // layered patch wins
		expect(surfaceAt(c, 8, 120).id).toBe('grass'); // outside x range
	});

	it('falls back to grass for unknown surface ids', () => {
		const c = makeFlatCourse({
			zones: [{ x0: -5, x1: 5, z0: 0, z1: 400, surface: 'lava' }],
		});
		expect(surfaceAt(c, 0, 50).id).toBe('grass');
	});
});
