/**
 * View-derived geometry — a leaf module (imports only constants/pitch) so both
 * the renderer and the scoring code can share it without an import cycle. Given
 * the canvas dimensions and the active clef it computes the staff layout, the
 * single `pitch → y` function, and the scroll speed. The leaf renderer and
 * Bronty's neck both call `yForDia`, keeping note height and pitch in lockstep
 * (spec §2). All clef-dependent staff metrics live in `CLEF_GEOM` and get folded
 * into the layout so the renderer/state never branch on clef themselves.
 */

import { MIN_SPEED, TRAVEL_SEC } from './constants.js';
import { diatonic } from './pitch.js';

/** @typedef {import('./state.js').View} View */
/** @typedef {'treble' | 'bass'} Clef */

/**
 * Per-clef staff geometry, all in diatonic units. `anchorDia` is the middle
 * line (the vertical pivot); `bottomLineDia`/`topLineDia` bound the 5 lines;
 * `landmarkDia` is Bronty's resting head height (treble: the G line; bass: the
 * F line — spec §2); `clef` is the Noto Music glyph for the symbol.
 *
 * @type {Record<Clef, { anchorDia: number, bottomLineDia: number, topLineDia: number, landmarkDia: number, glyph: string }>}
 */
export const CLEF_GEOM = {
	treble: {
		anchorDia: diatonic('B', 4),
		bottomLineDia: diatonic('E', 4),
		topLineDia: diatonic('F', 5),
		landmarkDia: diatonic('G', 4),
		glyph: '\u{1D11E}', // 𝄞
	},
	bass: {
		anchorDia: diatonic('D', 3),
		bottomLineDia: diatonic('G', 2),
		topLineDia: diatonic('A', 3),
		landmarkDia: diatonic('F', 3),
		glyph: '\u{1D122}', // 𝄢
	},
};

/**
 * Resolved staff geometry in CSS pixels for the current canvas size + clef.
 * Recomputed on resize / level change and stored on `state.layout` so update +
 * draw share one reference.
 *
 * @typedef {object} Layout
 * @property {number} hitX X of the hit line (where Bronty chomps).
 * @property {number} centerY Y of the staff's middle line (the anchor).
 * @property {number} lineGap Vertical distance between adjacent staff lines.
 * @property {number} half Half a lineGap — one diatonic step in pixels.
 * @property {number} leafRx Leaf horizontal radius (sets the crossing window width).
 * @property {number} anchorDia Diatonic position of the middle staff line.
 * @property {number} bottomLineDia Diatonic position of the lowest staff line.
 * @property {number} topLineDia Diatonic position of the highest staff line.
 * @property {number} landmarkDia Bronty's resting head height (the clef landmark).
 * @property {string} glyph The clef glyph to draw.
 */

/**
 * Compute the staff layout from the canvas dimensions and clef: hit line ~19%
 * from the left, staff centered vertically, line gap scaled to height and
 * clamped to a comfortable range, plus the clef's diatonic metrics.
 *
 * @param {View} view
 * @param {Clef} [clef]
 * @returns {Layout}
 */
export function computeLayout(view, clef = 'treble') {
	const lineGap = Math.min(Math.max(view.h * 0.085, 16), 34);
	const geom = CLEF_GEOM[clef];
	return {
		// Sit the hit line close to the left — near the clef and Bronty's reach.
		hitX: Math.max(120, view.w * 0.19),
		centerY: view.h * 0.52,
		lineGap,
		half: lineGap / 2,
		leafRx: lineGap * 0.52,
		anchorDia: geom.anchorDia,
		bottomLineDia: geom.bottomLineDia,
		topLineDia: geom.topLineDia,
		landmarkDia: geom.landmarkDia,
		glyph: geom.glyph,
	};
}

/**
 * The shared `pitch → y` function: map a diatonic staff position to a pixel Y.
 * Higher pitch → smaller Y (up the screen). Reads the clef's anchor from the
 * layout so the same call works for treble and bass.
 *
 * @param {Layout} layout
 * @param {number} dia
 * @returns {number}
 */
export function yForDia(layout, dia) {
	return layout.centerY - (dia - layout.anchorDia) * layout.half;
}

/**
 * Scroll speed in px/s. Derived from the on-screen travel distance so a leaf
 * takes `travelSec` to drift from the right edge to the hit line — slow and
 * generous on every screen size, floored at `MIN_SPEED`. `travelSec` is the
 * per-level speed knob (lower = faster).
 *
 * @param {View} view
 * @param {Layout} layout
 * @param {number} [travelSec]
 * @returns {number}
 */
export function scrollSpeed(view, layout, travelSec = TRAVEL_SEC) {
	return Math.max(MIN_SPEED, (view.w - layout.hitX) / travelSec);
}
