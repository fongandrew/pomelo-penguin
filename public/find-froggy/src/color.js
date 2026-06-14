/**
 * Colour math for picking Mommy frog's hue and her near-miss decoys, plus the
 * water-tint helper. The target frog colour is chosen in HSL so decoys can be
 * generated as controlled hue/saturation/lightness perturbations.
 */

import { clamp, rnd } from './util.js';

/**
 * Convert a `#rrggbb` hex string to `[hueDeg, sat, light]`.
 *
 * @param {string} hex
 * @returns {[number, number, number]}
 */
export function hexToHsl(hex) {
	const r = parseInt(hex.slice(1, 3), 16) / 255,
		g = parseInt(hex.slice(3, 5), 16) / 255,
		b = parseInt(hex.slice(5, 7), 16) / 255;
	const mx = Math.max(r, g, b),
		mn = Math.min(r, g, b);
	let h = 0,
		s = 0;
	const l = (mx + mn) / 2;
	if (mx !== mn) {
		const d = mx - mn;
		s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
		switch (mx) {
			case r:
				h = (g - b) / d + (g < b ? 6 : 0);
				break;
			case g:
				h = (b - r) / d + 2;
				break;
			default:
				h = (r - g) / d + 4;
		}
		h /= 6;
	}
	return [h * 360, s, l];
}

/**
 * Convert `[hueDeg, sat, light]` to a `#rrggbb` hex string.
 *
 * @param {number} h
 * @param {number} s
 * @param {number} l
 * @returns {string}
 */
export function hslToHex(h, s, l) {
	h /= 360;
	let r, g, b;
	if (s === 0) {
		r = g = b = l;
	} else {
		const q = l < 0.5 ? l * (1 + s) : l + s - l * s,
			p = 2 * l - q;
		/** @param {number} t */
		const hue = (t) => {
			if (t < 0) t += 1;
			if (t > 1) t -= 1;
			if (t < 1 / 6) return p + (q - p) * 6 * t;
			if (t < 1 / 2) return q;
			if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
			return p;
		};
		r = hue(h + 1 / 3);
		g = hue(h);
		b = hue(h - 1 / 3);
	}
	/** @param {number} v */
	const to = (v) => ('0' + Math.round(v * 255).toString(16)).slice(-2);
	return '#' + to(r) + to(g) + to(b);
}

/**
 * Lighten (`amt > 0`) or darken (`amt < 0`) a hex colour by a fraction.
 *
 * @param {string} hex
 * @param {number} amt
 * @returns {string}
 */
export function shade(hex, amt) {
	const n = parseInt(hex.slice(1), 16);
	let r = (n >> 16) & 255,
		g = (n >> 8) & 255,
		b = n & 255;
	const t = amt < 0 ? 0 : 255,
		p = Math.abs(amt);
	r = Math.round((t - r) * p) + r;
	g = Math.round((t - g) * p) + g;
	b = Math.round((t - b) * p) + b;
	return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

/**
 * A decoy hue that's *close enough* to the target to be tricky: shifts the hue
 * by 34–72°, with small saturation/lightness wobble.
 *
 * @param {number} h
 * @param {number} s
 * @param {number} l
 * @returns {string}
 */
export function nearMiss(h, s, l) {
	const dh = (Math.random() < 0.5 ? -1 : 1) * rnd(34, 72),
		ds = (Math.random() - 0.5) * 0.3,
		dl = (Math.random() - 0.5) * 0.28;
	return hslToHex((h + dh + 360) % 360, clamp(s + ds, 0.45, 0.96), clamp(l + dl, 0.4, 0.74));
}

/**
 * A clearly-different decoy hue, 80–280° off the target.
 *
 * @param {number} h
 * @returns {string}
 */
export function farColor(h) {
	return hslToHex((h + rnd(80, 280)) % 360, rnd(0.55, 0.9), rnd(0.48, 0.66));
}

/**
 * Interpolate the water tint (an `r,g,b` triple string for CSS) by depth `t`,
 * so creatures lower in the world sit in slightly deeper-blue water.
 *
 * @param {number} t
 * @returns {string}
 */
export function waterRGB(t) {
	t = clamp(t, 0, 1);
	const a = /** @type {[number, number, number]} */ ([163, 224, 244]),
		b = /** @type {[number, number, number]} */ ([93, 177, 228]);
	return (
		Math.round(a[0] + (b[0] - a[0]) * t) +
		',' +
		Math.round(a[1] + (b[1] - a[1]) * t) +
		',' +
		Math.round(a[2] + (b[2] - a[2]) * t)
	);
}
