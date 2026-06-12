/**
 * Analytic heightfield sampling. The course is a strip along +z (downhill);
 * height is the base slope plus undulation waves plus authored features
 * (bumps/dips, ramp wedges with cliff lips, ridge dividers) plus a valley
 * profile that curls the edges up to keep play in bounds. Everything is a pure
 * function of course data, so physics and rendering sample the exact same
 * ground and the whole thing unit-tests without a GPU or a physics engine.
 */

import { surfaceById } from './surfaces.js';

/** @typedef {import('./course.js').Course} Course */

/**
 * @param {number} t
 * @returns {number}
 */
function smoothstep(t) {
	const c = Math.min(1, Math.max(0, t));
	return c * c * (3 - 2 * c);
}

/**
 * Terrain height at (x, z).
 *
 * @param {Course} course
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function heightAt(course, x, z) {
	let h = -course.drop * (z / course.length);
	for (const w of course.waves) {
		h += w.amp * Math.sin((Math.PI * 2 * z) / w.len + w.phase);
	}
	for (const f of course.features) {
		switch (f.type) {
			case 'bump': {
				const dx = (x - f.x) / f.rx;
				const dz = (z - f.z) / f.rz;
				h += f.h * Math.exp(-(dx * dx + dz * dz));
				break;
			}
			case 'ramp': {
				// Ease-in profile (t²): slope is steepest right at the cliff lip,
				// so the panda leaves it moving upward — a real ski-jump kick
				// (spec §5: ramps for air).
				const dx = x - f.x;
				const dz = z - f.z;
				if (Math.abs(dx) <= f.w / 2 && dz >= 0 && dz <= f.len) {
					const t = dz / f.len;
					const lat = smoothstep(f.w / 2 - Math.abs(dx));
					h += f.h * t * t * lat;
				}
				break;
			}
			case 'ridge': {
				// Lane divider between branch routes; fades in/out over 6 units.
				if (z >= f.z0 && z <= f.z1) {
					const dx = (x - f.x) / f.w;
					const lon = smoothstep(Math.min(z - f.z0, f.z1 - z) / 6);
					h += f.h * Math.exp(-dx * dx) * lon;
				}
				break;
			}
		}
	}
	// Valley profile: edges curl up so stray lines roll back into play.
	const over = Math.abs(x) - (course.width / 2 - 3.5);
	if (over > 0) h += course.valley * over * over;
	return h;
}

/**
 * Outward surface normal at (x, z), by central differences.
 *
 * @param {Course} course
 * @param {number} x
 * @param {number} z
 * @returns {{ x: number, y: number, z: number }}
 */
export function normalAt(course, x, z) {
	const e = 0.25;
	const dhdx = (heightAt(course, x + e, z) - heightAt(course, x - e, z)) / (2 * e);
	const dhdz = (heightAt(course, x, z + e) - heightAt(course, x, z - e)) / (2 * e);
	const len = Math.hypot(dhdx, 1, dhdz);
	return { x: -dhdx / len, y: 1 / len, z: -dhdz / len };
}

/**
 * Surface material under (x, z). Zones are axis-aligned rects; the last
 * matching zone wins so designers can layer patches over broad strips.
 *
 * @param {Course} course
 * @param {number} x
 * @param {number} z
 * @returns {import('./surfaces.js').Surface}
 */
export function surfaceAt(course, x, z) {
	let id = 'grass';
	for (const zone of course.zones) {
		if (x >= zone.x0 && x <= zone.x1 && z >= zone.z0 && z <= zone.z1) id = zone.surface;
	}
	return surfaceById(id);
}
