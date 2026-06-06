/**
 * Pure scoring math: where a leaf is at a given moment, how wide its crossing
 * window is, which pending leaf a press should be judged against, and how clean
 * the timing was. No state mutation and no DOM/audio — the orchestration lives
 * in input.js (`pressNote`) and update.js, both of which lean on these helpers.
 */

import { HIT_GRACE_PX, TUNING } from './constants.js';

/** @typedef {import('./state.js').Leaf} Leaf */
/** @typedef {import('./view.js').Layout} Layout */

/**
 * X position of a leaf's center at the current clock. A leaf sits exactly on the
 * hit line when `clock === leaf.tAtLine`; before that it's to the right.
 *
 * @param {Leaf} leaf
 * @param {Layout} layout
 * @param {number} speed px/s
 * @param {number} clock Seconds since the song started.
 * @returns {number}
 */
export function leafX(leaf, layout, speed, clock) {
	return layout.hitX + speed * (leaf.tAtLine - clock);
}

/**
 * Half-width of the crossing window in seconds: the time the leaf body (plus a
 * little grace) overlaps the hit line. Slower scroll → wider window, so a
 * beginner gets more time (spec §5).
 *
 * @param {Layout} layout
 * @param {number} speed px/s
 * @returns {number}
 */
export function hitWindowSec(layout, speed) {
	return (layout.leafRx + HIT_GRACE_PX) / speed;
}

/**
 * The pending leaf nearest the hit line, if one is currently inside the crossing
 * window. This is the leaf a keypress will be judged against, regardless of
 * whether the pressed note is correct.
 *
 * @param {Leaf[]} leaves
 * @param {Layout} layout
 * @param {number} speed
 * @param {number} clock
 * @returns {Leaf | null}
 */
export function findTargetLeaf(leaves, layout, speed, clock) {
	const window = hitWindowSec(layout, speed);
	/** @type {Leaf | null} */
	let best = null;
	let bestDelta = Infinity;
	for (const leaf of leaves) {
		if (leaf.state !== 'pending') continue;
		const delta = Math.abs(leaf.tAtLine - clock);
		if (delta <= window && delta < bestDelta) {
			best = leaf;
			bestDelta = delta;
		}
	}
	return best;
}

/** @typedef {'perfect' | 'good' | 'hit'} Grade */

/**
 * Grade the timing of a correct press by how close it landed to the beat center.
 * All three grades score +1; `perfect`/`good` just earn nicer feedback (spec §5).
 *
 * @param {number} deltaSec Absolute seconds between the press and the beat center.
 * @returns {Grade}
 */
export function gradeTiming(deltaSec) {
	if (deltaSec <= TUNING.perfect) return 'perfect';
	if (deltaSec <= TUNING.good) return 'good';
	return 'hit';
}
