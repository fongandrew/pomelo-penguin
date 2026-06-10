/**
 * Hand-drawn art layer: rig definitions + a tiny image loader.
 *
 * The idea (a "puppet rig"): instead of one flat sprite per character — which
 * would quantise the smooth, procedurally-animated motion we like (e.g. the
 * crab's scuttle) into a handful of discrete poses — each character is drawn as
 * a few separate **parts** (body, leg, claw, …). render.js composites those
 * parts every frame under the exact same `Math.sin(…)` transforms that already
 * drive the vector art, so the motion stays continuous and buttery while the
 * fills become hand-drawn.
 *
 * This module is the data + loading half: it owns the rig geometry (part sizes
 * and pivot anchors) and a singleton image registry. render.js is the drawing
 * half. Loading is fire-and-forget at boot; draw stays synchronous and just
 * checks readiness per frame, falling back to the vector art until the PNGs
 * arrive (so the game runs with zero assets present).
 *
 * Coordinate convention for a part: `w`/`h` are the on-screen render size in
 * world pixels (the PNG is authored larger — see scripts/jumpy-chick/gen-
 * placeholder-parts.js — and scaled down for crisp edges). `anchorX`/`anchorY`
 * are the pivot **inside that w×h box**, in the same world units: the point that
 * gets placed at the attach position and that rotations pivot around. The
 * placeholder generator draws each part against these exact numbers, so real
 * art exported at the documented box size with the same pivot drops straight in.
 */

const ASSET_DIR = './assets/';

/**
 * One drawable part: its source file, on-screen size, and pivot anchor. `img`
 * is filled in by `loadSprites` and is null until then.
 *
 * @typedef {object} Part
 * @property {string} src Filename under assets/.
 * @property {number} w On-screen width in world px.
 * @property {number} h On-screen height in world px.
 * @property {number} anchorX Pivot x within the w×h box (world px).
 * @property {number} anchorY Pivot y within the w×h box (world px).
 * @property {HTMLImageElement | null} img Loaded image, or null until loaded.
 */

/**
 * @param {string} src
 * @param {number} w
 * @param {number} h
 * @param {number} anchorX
 * @param {number} anchorY
 * @returns {Part}
 */
function part(src, w, h, anchorX, anchorY) {
	return { src, w, h, anchorX, anchorY, img: null };
}

/**
 * The crab rig. Geometry is chosen to overlay the existing vector crab
 * (enemy w:32, h:22 — see platforms.js): the body shell's centre is the body
 * part's anchor and lands at the same point the vector body ellipse is drawn,
 * the three hips sit where the vector legs sprout, and the claws ride the
 * leading/trailing edges. Mirror these boxes/anchors when exporting real art.
 *
 * @typedef {object} CrabRig
 * @property {Part} body Shell + eye-stalks + highlight, baked into one drawing.
 * @property {Part} leg One leg, instanced 6× (3 hips × 2 sides) with per-leg phase.
 * @property {Part} claw One claw, instanced 2× (leading + trailing, mirrored).
 * @property {number[]} hips Local x of each hip, relative to the body centre.
 * @property {number} hipY Local y of the hips, relative to the body centre.
 */

/** @type {CrabRig} */
export const CRAB_RIG = {
	body: part('crab-body.png', 36, 32, 18, 20),
	leg: part('crab-leg.png', 10, 15, 5, 1),
	claw: part('crab-claw.png', 14, 12, 2, 6),
	hips: [-10, 0, 10],
	hipY: 4,
};

/** Every rig, for bulk loading. */
const RIGS = [CRAB_RIG];

/** Every part across all rigs (deduped by identity). */
function allParts() {
	/** @type {Part[]} */
	const parts = [];
	for (const rig of RIGS) {
		for (const value of Object.values(rig)) {
			// Skip the non-Part fields (hips array, hipY number).
			if (value && typeof value === 'object' && 'src' in value) {
				parts.push(/** @type {Part} */ (value));
			}
		}
	}
	return parts;
}

/**
 * Is a single part ready to draw? An <img> is paintable once it has both
 * completed and decoded to a non-zero size (a 404 leaves complete=true but
 * naturalWidth=0, which is exactly the fall-back-to-vector case).
 *
 * @param {Part} p
 * @returns {boolean}
 */
export function partReady(p) {
	return !!p.img && p.img.complete && p.img.naturalWidth > 0;
}

/**
 * Is a whole rig ready? All-or-nothing so a half-loaded character never paints
 * a hand-drawn body on vector legs (or vice-versa) for a frame.
 *
 * @param {CrabRig} rig
 * @returns {boolean}
 */
export function crabRigReady(rig) {
	return partReady(rig.body) && partReady(rig.leg) && partReady(rig.claw);
}

/**
 * Kick off loading every rig's images. Fire-and-forget: returns a promise that
 * resolves once all images have settled (loaded or failed) for callers that
 * want to await it, but the render loop doesn't — it just polls `*Ready`. Safe
 * to call when the PNGs don't exist yet: failed loads simply leave the rig
 * "not ready" and the vector fallback keeps drawing.
 *
 * @returns {Promise<void>}
 */
export function loadSprites() {
	if (typeof Image === 'undefined') return Promise.resolve();
	const parts = allParts();
	return Promise.all(
		parts.map(
			(p) =>
				new Promise((resolve) => {
					const img = new Image();
					img.onload = () => resolve(undefined);
					img.onerror = () => resolve(undefined);
					img.src = ASSET_DIR + p.src;
					p.img = img;
				}),
		),
	).then(() => undefined);
}
