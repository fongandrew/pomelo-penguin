/**
 * View-derived geometry — a leaf module (imports only constants/pitch) so both
 * the renderer and the scoring code can share it without an import cycle. Given
 * the canvas dimensions and the active clef it computes the staff layout, the
 * single `pitch → y` function, and the scroll speed. The leaf renderer and
 * Bronty's neck both call `yForDia`, keeping note height and pitch in lockstep
 * (spec §2). All clef-dependent staff metrics live in `CLEF_GEOM` and get folded
 * into the layout so the renderer/state never branch on clef themselves.
 */

import { BRONTY, MIN_SPEED, TRAVEL_SEC } from './constants.js';
import { diatonic } from './pitch.js';

/** @typedef {import('./state.js').View} View */
/** @typedef {'treble' | 'bass'} Clef */

/**
 * Per-clef staff geometry, all in diatonic units. `anchorDia` is the middle
 * line (the vertical pivot); `bottomLineDia`/`topLineDia` bound the 5 lines;
 * `landmarkDia` is Bronty's resting head height (treble: the G line; bass: the
 * F line — spec §2); `glyph` is the Noto Music symbol. The `clef*` fields tune
 * how the glyph is drawn: `clefHSpaces` its height in staff spaces, `clefCenter`
 * the line its bounding box centers on, `clefX` its horizontal placement, and
 * `clefDy` a small vertical nudge (staff spaces). The treble glyph is tall and
 * curls well past the staff; the bass glyph is squat and hugs the upper lines,
 * so they need different sizes and anchors.
 *
 * `clefAscRatio`/`clefDescRatio` are the glyph's rendered ink extent above/below
 * the alphabetic baseline as a fraction of font-size. They're baked constants
 * (measured from the actual Noto-Music outline — identical on Chrome and iPad
 * Safari) so the renderer sizes and centers the glyph WITHOUT a runtime
 * `measureText` or pixel scan. `measureText`'s metrics disagree between engines
 * (WebKit clamps the bass clef's negative descent), and a runtime pixel scan
 * raced the webfont load and cached a fallback-font ratio — which blew the treble
 * up ~2.4×. Baked constants are deterministic everywhere.
 *
 * @type {Record<Clef, { anchorDia: number, bottomLineDia: number, topLineDia: number, landmarkDia: number, glyph: string, clefHSpaces: number, clefCenter: number, clefX: number, clefDy: number, clefAscRatio: number, clefDescRatio: number }>}
 */
export const CLEF_GEOM = {
	treble: {
		anchorDia: diatonic('B', 4),
		bottomLineDia: diatonic('E', 4),
		topLineDia: diatonic('F', 5),
		landmarkDia: diatonic('G', 4),
		glyph: '\u{1D11E}', // 𝄞
		clefHSpaces: 7.0,
		clefCenter: diatonic('B', 4),
		clefX: 12,
		clefDy: 0.18,
		clefAscRatio: 1.34,
		clefDescRatio: 0.395,
	},
	bass: {
		anchorDia: diatonic('D', 3),
		bottomLineDia: diatonic('G', 2),
		topLineDia: diatonic('A', 3),
		landmarkDia: diatonic('F', 3),
		glyph: '\u{1D122}', // 𝄢
		// Squat glyph centered just above the F line, nudged down a hair so the
		// curl's left end lands on the F line.
		clefHSpaces: 3.5,
		clefCenter: diatonic('E', 3),
		clefX: 12,
		clefDy: 0.22,
		clefAscRatio: 0.905,
		clefDescRatio: -0.105,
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
 * @property {number} clefHSpaces Glyph height in staff spaces.
 * @property {number} clefCenter Diatonic line the glyph's bounding box centers on.
 * @property {number} clefX Glyph horizontal placement (px from the left).
 * @property {number} clefDy Vertical nudge for the glyph, in staff spaces.
 * @property {number} clefAscRatio Glyph ink extent above the baseline ÷ font-size (baked).
 * @property {number} clefDescRatio Glyph ink extent below the baseline ÷ font-size (baked).
 * @property {number} contentLeft Wide-screen left shift of the measure, freeing room for Bronty's neck.
 * @property {number} keyCount Number of key-signature accidentals (0 = none).
 * @property {number} keySigX X of the first key-signature symbol (just right of the clef).
 * @property {number} restHeadX Bronty's resting head-center X (over the clef when a key signature shows).
 */

/** Vertical clearance (px) reserved at the top for the HUD badges + mute button. */
const TOP_PAD = 60;
/** Small clearance kept above the canvas bottom. */
const BOTTOM_PAD = 12;
/**
 * Half-steps of vertical room the staff + a few ledger lines need on screen.
 * ~9 each side of the center covers the full treble (C4–C6) and bass (C2–C4)
 * ranges plus a leaf radius; on short screens the line gap shrinks to fit this.
 */
const RESERVE_HALFSTEPS = 19;

/**
 * Compute the staff layout from the canvas dimensions and clef: hit line ~16%
 * from the left, line gap scaled to height (and shrunk on short screens so the
 * staff + ledger notes fit between the HUD and the bottom), staff centered but
 * never so high that the top ledger notes slip under the HUD, plus the clef's
 * diatonic metrics.
 *
 * @param {View} view
 * @param {Clef} [clef]
 * @param {number} [keyCount] Number of key-signature accidentals to reserve room for.
 * @returns {Layout}
 */
export function computeLayout(view, clef = 'treble', keyCount = 0) {
	const maxGapToFit = (view.h - TOP_PAD - BOTTOM_PAD) / (RESERVE_HALFSTEPS * 0.5);
	const lineGap = Math.min(Math.max(Math.min(view.h * 0.085, maxGapToFit), 14), 34);
	const half = lineGap / 2;
	// ~52% on tall screens, pushed down on short ones so the highest notes (a few
	// ledger lines above the staff) stay clear of the HUD.
	const centerY = Math.max(view.h * 0.52, TOP_PAD + 9 * half);
	// On wider screens (tablet landscape and up) shift the whole measure right so
	// Bronty's neck — which still emerges from the left edge — has a longer, more
	// glorious runway. A moderate amount; zero on phones.
	const contentLeft = Math.min(Math.max((view.w - 840) * 0.11, 0), 110);
	const geom = CLEF_GEOM[clef];
	// Reserve room between the clef and the hit line for the key signature so the
	// accidentals sit clear of the (wide) clef glyph and the leaves. The treble
	// clef ink runs ~3 staff-spaces wide, so the first symbol starts well past it.
	const keySigStep = lineGap * 1.05;
	const keySigX = geom.clefX + contentLeft + lineGap * 3.7;
	const keySigW = keyCount * keySigStep;
	const baseHitX = Math.max(108, view.w * 0.15) + contentLeft;
	// When a key signature shows, tuck Bronty's resting head over the clef glyph so
	// it never covers the accidentals; otherwise keep the roomier default rest spot.
	const restHeadX =
		keyCount > 0 ? geom.clefX + contentLeft + lineGap * 0.9 : BRONTY.restX + contentLeft;
	return {
		// Sit the hit line near the left — near the clef and Bronty's reach. With a
		// key signature, push it past the last accidental so leaves never collide.
		hitX: keyCount > 0 ? Math.max(baseHitX, keySigX + keySigW + lineGap * 1.3) : baseHitX,
		centerY,
		lineGap,
		half,
		leafRx: lineGap * 0.52,
		contentLeft,
		keyCount,
		keySigX,
		restHeadX,
		anchorDia: geom.anchorDia,
		bottomLineDia: geom.bottomLineDia,
		topLineDia: geom.topLineDia,
		landmarkDia: geom.landmarkDia,
		glyph: geom.glyph,
		clefHSpaces: geom.clefHSpaces,
		clefCenter: geom.clefCenter,
		clefX: geom.clefX + contentLeft,
		clefDy: geom.clefDy,
		clefAscRatio: geom.clefAscRatio,
		clefDescRatio: geom.clefDescRatio,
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
