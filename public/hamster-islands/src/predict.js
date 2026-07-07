/**
 * The jump-arc predictor behind the dotted preview line: integrates the same
 * air-drag + gravity model as the engine (gravity comes from the live
 * `state.gEst` estimate) and classifies where the arc first lands — a raft or
 * island top (good), a rock face (blocked), an urchin (bad!) or the water.
 */

import { AIR_DAMP, ISLAND_TOP_Y, JUMP_VX, JUMP_VY, WATER_Y } from './constants.js';
import { matter } from './matter.js';
import { ROCK_BASE_Y } from './world.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./matter.js').GameBody} GameBody */

/** @typedef {{ x: number, y: number, ok: boolean, block?: boolean }} Marker */

/**
 * @param {number} a
 * @param {number} b
 * @param {number} t
 */
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Would the arc point (x, y) land somewhere safe?
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export function predictHit(state, x, y) {
	const { Bounds } = matter();
	const { Composite } = matter();
	if (state.engine) {
		for (const body of Composite.allBodies(state.engine.world)) {
			const b = /** @type {GameBody} */ (body);
			if (b.gItem && Bounds.contains(b.bounds, { x, y })) return true;
		}
	}
	for (const isle of state.level.islands) {
		if (Math.abs(x - isle.x) < isle.hw && y > ISLAND_TOP_Y - 6) return true;
	}
	return false;
}

/**
 * Integrate the charged jump and find the first meaningful contact.
 *
 * @param {State} state
 * @returns {{ pts: { x: number, y: number }[], marker: Marker | null }}
 */
export function predict(state) {
	const ham = state.ham;
	const charging = state.charging;
	if (!ham || !charging) return { pts: [], marker: null };
	const c = charging.c;
	const dir = charging.dir;
	let vx = dir * lerp(JUMP_VX[0], JUMP_VX[1], c);
	let vy = -lerp(JUMP_VY[0], JUMP_VY[1], c);
	let x = ham.position.x;
	let y = ham.position.y - 2;
	const pts = [{ x, y }];
	/** @type {Marker | null} */
	let marker = null;
	for (let i = 0; i < 200; i++) {
		vx *= AIR_DAMP;
		vy = vy * AIR_DAMP + state.gEst;
		x += vx;
		y += vy;
		pts.push({ x, y });
		if (i > 2) {
			const hard = hitsHardObstacle(state, x, y);
			if (hard) {
				marker = hard;
				break;
			}
			if (predictHit(state, x, y)) {
				marker = { x, y, ok: true };
				break;
			}
		}
		if (y > WATER_Y) {
			marker = { x, y: WATER_Y, ok: false };
			break;
		}
		if (x < 0 || x > state.level.worldW) break;
	}
	return { pts, marker };
}

/**
 * Rocks block an arc unless it clears to the top (you CAN stand on a rock);
 * urchins are always a bad landing.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {Marker | null}
 */
function hitsHardObstacle(state, x, y) {
	for (const rock of state.level.rocks) {
		if (Math.abs(x - rock.x) < 20 && y > rock.top && y < ROCK_BASE_Y) {
			if (y < rock.top + 10) return { x, y, ok: true };
			return { x, y, ok: false, block: true };
		}
	}
	for (const u of state.level.urchins) {
		if (Math.abs(x - u.x) < 25 && y > WATER_Y - 12) return { x, y, ok: false };
	}
	return null;
}
