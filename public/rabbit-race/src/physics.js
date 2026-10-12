/**
 * Hop physics. Runners only move by jumping: a charged jump launches them on a
 * plain ballistic arc (no air drag), and they land on the grass or get bonked
 * by whatever they touch. Everything advances in fixed `STEP_MS` steps so the
 * dotted jump preview (`predict`) and the CPU rival's planning see exactly
 * the arc the real jump will fly — moving smashers included.
 */

import {
	BUNNY_H,
	BUNNY_HW,
	GRAVITY,
	GROUND_Y,
	JUMP_VX,
	JUMP_VY,
	PIT_FALL,
	PIT_LIP,
	STEP_MS,
} from './constants.js';
import { obstacleBoxes, pitAt } from './course.js';

/** @typedef {import('./course.js').Course} Course */

/**
 * The movable part of a runner — enough to simulate one.
 *
 * @typedef {object} Body
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {boolean} grounded
 */

/** @typedef {'none' | 'land' | 'hit'} StepEvent */

/**
 * @param {number} a
 * @param {number} b
 * @param {number} t
 */
export const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Launch velocity for a charge in 0..1 and a direction (±1).
 *
 * @param {number} c
 * @param {number} dir
 */
export function jumpVelocity(c, dir) {
	const k = Math.max(0, Math.min(1, c));
	return { vx: dir * lerp(JUMP_VX[0], JUMP_VX[1], k), vy: -lerp(JUMP_VY[0], JUMP_VY[1], k) };
}

/**
 * Which obstacle (index) a runner with feet at (x, y) is touching at race
 * time `t`, or -1. Falling deep enough into a pit counts too.
 *
 * @param {Course} course
 * @param {number} x
 * @param {number} y
 * @param {number} t
 * @param {boolean} [boxes] Check the hurt boxes (false while invulnerable).
 */
export function hitTest(course, x, y, t, boxes = true) {
	const obs = course.obstacles;
	for (let i = 0; i < obs.length; i++) {
		const ob = /** @type {import('./course.js').Obstacle} */ (obs[i]);
		if (ob.x1 < x - 80 || ob.x0 > x + 80) continue;
		if ((ob.kind === 'fire' || ob.kind === 'water') && y > GROUND_Y + PIT_FALL) {
			if (x > ob.x0 && x < ob.x1) return i;
		}
		if (!boxes) continue;
		for (const b of obstacleBoxes(ob, t)) {
			if (x + BUNNY_HW > b.x0 && x - BUNNY_HW < b.x1 && y > b.y0 && y - BUNNY_H < b.y1) {
				return i;
			}
		}
	}
	return -1;
}

/**
 * Advance a body by one fixed step at race time `t` (the time at the end of
 * the step). Returns what happened; on 'hit' the caller asks `hitTest` again
 * for the culprit (cheap, and keeps this signature small).
 *
 * @param {Course} course
 * @param {Body} body
 * @param {number} t
 * @param {boolean} [boxes]
 * @returns {StepEvent}
 */
export function step(course, body, t, boxes = true) {
	/** @type {StepEvent} */
	let ev = 'none';
	if (!body.grounded) {
		const dt = STEP_MS / 1000;
		const prevY = body.y;
		body.vy += GRAVITY * dt;
		body.x += body.vx * dt;
		body.y += body.vy * dt;
		// Below the grass you can only be inside a pit: its walls hold you in.
		if (body.y > GROUND_Y + 1) {
			const pit = pitAt(course, body.x) ?? pitAt(course, body.x - body.vx * dt);
			if (pit) {
				body.x = Math.max(pit.x0 + PIT_LIP + 1, Math.min(pit.x1 - PIT_LIP - 1, body.x));
				body.vx = 0;
			}
		}
		if (body.vy > 0 && prevY <= GROUND_Y && body.y >= GROUND_Y && !pitAt(course, body.x)) {
			body.y = GROUND_Y;
			body.vx = 0;
			body.vy = 0;
			body.grounded = true;
			ev = 'land';
		}
		const edge = 40;
		if (body.x < edge || body.x > course.length - edge) {
			body.x = Math.max(edge, Math.min(course.length - edge, body.x));
			body.vx = 0;
		}
	}
	if (hitTest(course, body.x, body.y, t, boxes) >= 0) ev = 'hit';
	return ev;
}

/**
 * @typedef {object} Prediction
 * @property {{ x: number, y: number }[]} pts Arc samples for the dotted line.
 * @property {{ x: number, y: number, ok: boolean, t: number } | null} end Where
 *   the arc stops: a landing (`ok`) or a bonk; `t` is the race time it happens.
 */

/**
 * Fly a would-be jump from (x, GROUND_Y) launched at race time `t0` and report
 * where it ends — the dotted preview, and the CPU rival's crystal ball.
 *
 * @param {Course} course
 * @param {number} x
 * @param {number} c
 * @param {number} dir
 * @param {number} t0
 * @param {number} [every] Keep every Nth point (0 = endpoints only).
 * @returns {Prediction}
 */
export function predict(course, x, c, dir, t0, every = 3) {
	const v = jumpVelocity(c, dir);
	/** @type {Body} */
	const body = { x, y: GROUND_Y, vx: v.vx, vy: v.vy, grounded: false };
	const pts = [{ x: body.x, y: body.y }];
	let t = t0;
	for (let i = 1; i < 400; i++) {
		t += STEP_MS;
		const ev = step(course, body, t);
		if (every > 0 && i % every === 0) pts.push({ x: body.x, y: body.y });
		if (ev === 'hit') {
			pts.push({ x: body.x, y: body.y });
			return { pts, end: { x: body.x, y: body.y, ok: false, t } };
		}
		if (ev === 'land') {
			pts.push({ x: body.x, y: body.y });
			return { pts, end: { x: body.x, y: body.y, ok: true, t } };
		}
	}
	return { pts, end: null };
}
