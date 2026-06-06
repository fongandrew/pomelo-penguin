/**
 * View-derived geometry — a leaf module (imports only constants/pitch) so both
 * the renderer and the scoring code can share it without an import cycle. Given
 * the canvas dimensions it computes the staff layout, the single `pitch → y`
 * function, and the scroll speed. The leaf renderer and Bronty's neck both call
 * `yForDia`, keeping note height and pitch in lockstep (spec §2).
 */

import { MIN_SPEED, TRAVEL_SEC } from './constants.js';
import { diatonic } from './pitch.js';

/** @typedef {import('./state.js').View} View */

/** Diatonic position of the treble staff's middle line (B4) — the vertical anchor. */
const ANCHOR_DIA = diatonic('B', 4);

/**
 * Resolved staff geometry in CSS pixels for the current canvas size. Recomputed
 * on resize and stored on `state.layout` so update + draw share one reference.
 *
 * @typedef {object} Layout
 * @property {number} hitX X of the hit line (where Bronty chomps).
 * @property {number} centerY Y of the staff's middle line (B4).
 * @property {number} lineGap Vertical distance between adjacent staff lines.
 * @property {number} half Half a lineGap — one diatonic step in pixels.
 * @property {number} leafRx Leaf horizontal radius (sets the crossing window width).
 */

/**
 * Compute the staff layout from the canvas dimensions. Mirrors the prototype's
 * `layout()`: hit line ~24% from the left, staff centered vertically, line gap
 * scaled to height and clamped to a comfortable range.
 *
 * @param {View} view
 * @returns {Layout}
 */
export function computeLayout(view) {
	const lineGap = Math.min(Math.max(view.h * 0.085, 16), 34);
	return {
		// Sit the hit line close to the left — near the clef and Bronty's reach.
		hitX: Math.max(120, view.w * 0.19),
		centerY: view.h * 0.52,
		lineGap,
		half: lineGap / 2,
		leafRx: lineGap * 0.52,
	};
}

/**
 * The shared `pitch → y` function: map a diatonic staff position to a pixel Y.
 * Higher pitch → smaller Y (up the screen).
 *
 * @param {Layout} layout
 * @param {number} dia
 * @returns {number}
 */
export function yForDia(layout, dia) {
	return layout.centerY - (dia - ANCHOR_DIA) * layout.half;
}

/**
 * Scroll speed in px/s. Derived from the on-screen travel distance so a leaf
 * takes a fixed `TRAVEL_SEC` to drift from the right edge to the hit line —
 * slow and generous on every screen size, floored at `MIN_SPEED`.
 *
 * @param {View} view
 * @param {Layout} layout
 * @returns {number}
 */
export function scrollSpeed(view, layout) {
	return Math.max(MIN_SPEED, (view.w - layout.hitX) / TRAVEL_SEC);
}
