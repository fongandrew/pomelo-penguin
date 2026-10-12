/**
 * Hop physics on uneven ground. Runners move by jumping: a charged jump
 * launches them on a plain ballistic arc. The terrain shapes what happens
 * next — steps and block sides are walls you bounce off, block undersides
 * bump your head, slides carry you downhill (maybe into a hazard), and the
 * hazards themselves bonk you. Everything advances in fixed `STEP_MS` steps
 * so the dotted jump preview (`predict`) sees exactly the arc the real jump
 * will fly — moving smashers included.
 */

import {
	BOUNCE,
	BUNNY_H,
	BUNNY_HW,
	FRICTION,
	GRAVITY,
	JUMP_VX,
	JUMP_VY,
	PIT_FALL,
	SLIDE_ACC,
	SLIDE_MAX,
	STEP_MS,
	STEP_SNAP,
	WALL_TOL,
} from './constants.js';
import { groundAt, obstacleBoxes, slopeAt } from './course.js';

/** @typedef {import('./course.js').Course} Course */
/** @typedef {import('./course.js').Block} Block */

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
		if ((ob.kind === 'fire' || ob.kind === 'water') && y > ob.y + PIT_FALL) {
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
 * Is `x` (a runner's middle) over block `b`'s top? A little forgiving, so a
 * toe on the edge still counts.
 *
 * @param {Block} b
 * @param {number} x
 */
function overTop(b, x) {
	return x > b.x0 - 6 && x < b.x1 + 6;
}

/**
 * The highest surface at `x` whose top is at or below `y` (within a pixel or
 * two): ground or a block top. Infinity over a pit with nothing else under.
 *
 * @param {Course} course
 * @param {number} x
 * @param {number} y
 */
export function floorBelow(course, x, y) {
	let best = groundAt(course, x);
	if (best < y - 2) best = Infinity;
	for (const b of course.blocks) {
		if (overTop(b, x) && b.y0 >= y - 2 && b.y0 < best) best = b.y0;
	}
	return best;
}

/**
 * Is the runner standing on a block (rather than the ground)?
 *
 * @param {Course} course
 * @param {number} x
 * @param {number} y
 */
function onBlock(course, x, y) {
	return course.blocks.some((b) => overTop(b, x) && Math.abs(b.y0 - y) < 2);
}

/**
 * Move sideways by `dx`, bouncing off step faces, pit walls and block sides
 * (or stepping up onto a lip small enough to climb). Returns true if the
 * runner ended up standing on something it stepped onto.
 *
 * @param {Course} course
 * @param {Body} body
 * @param {number} dx
 */
function moveX(course, body, dx) {
	if (dx === 0) return false;
	const dir = dx > 0 ? 1 : -1;
	body.x += dx;
	const bounce = () => {
		body.x -= dx;
		body.vx = -body.vx * BOUNCE;
	};
	// The ground ahead is a wall if it's well above our feet.
	const front = groundAt(course, body.x + dir * BUNNY_HW);
	if (front !== Infinity && front < body.y - WALL_TOL) {
		bounce();
		return false;
	}
	let stepped = false;
	const under = groundAt(course, body.x);
	if (under < body.y && body.y - under <= STEP_SNAP && body.vy >= 0) {
		body.y = under;
		stepped = true;
	}
	for (const b of course.blocks) {
		const overlaps =
			body.x + BUNNY_HW > b.x0 &&
			body.x - BUNNY_HW < b.x1 &&
			body.y > b.y0 &&
			body.y - BUNNY_H < b.y1;
		if (!overlaps) continue;
		if (body.y - b.y0 <= STEP_SNAP && body.vy >= 0 && overTop(b, body.x)) {
			body.y = b.y0;
			stepped = true;
			continue;
		}
		body.x = dir > 0 ? b.x0 - BUNNY_HW - 0.01 : b.x1 + BUNNY_HW + 0.01;
		body.vx = -body.vx * BOUNCE;
		return false;
	}
	return stepped;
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
	const dt = STEP_MS / 1000;
	if (body.grounded) {
		const support = floorBelow(course, body.x, body.y);
		if (support > body.y + 3) {
			// The ground fell away (slid off an edge): fall.
			body.grounded = false;
			body.vy = 0;
		} else {
			body.y = support;
			const slope = onBlock(course, body.x, body.y) ? 0 : slopeAt(course, body.x);
			if (slope !== 0) {
				// On a slide: pick up speed downhill.
				body.vx += ((SLIDE_ACC * slope) / Math.sqrt(1 + slope * slope)) * dt;
				body.vx = Math.max(-SLIDE_MAX, Math.min(SLIDE_MAX, body.vx));
			} else if (body.vx !== 0) {
				const slow = FRICTION * dt;
				body.vx = Math.abs(body.vx) <= slow ? 0 : body.vx - Math.sign(body.vx) * slow;
			}
			if (body.vx !== 0) {
				moveX(course, body, body.vx * dt);
				const next = floorBelow(course, body.x, body.y - STEP_SNAP);
				const give = Math.abs(slope * body.vx * dt) * 2 + 4;
				if (next <= body.y + give) body.y = next;
				else {
					body.grounded = false;
					body.vy = 0;
				}
			}
		}
	}
	if (!body.grounded) {
		body.vy += GRAVITY * dt;
		if (moveX(course, body, body.vx * dt)) {
			ev = land(course, body);
		} else {
			const prevY = body.y;
			body.y += body.vy * dt;
			if (body.vy >= 0) {
				const floor = landingFloor(course, body.x, prevY, body.y);
				if (floor !== Infinity) {
					body.y = floor;
					ev = land(course, body);
				}
			} else {
				for (const b of course.blocks) {
					const under =
						body.x + BUNNY_HW > b.x0 &&
						body.x - BUNNY_HW < b.x1 &&
						prevY - BUNNY_H >= b.y1 - 1 &&
						body.y - BUNNY_H < b.y1;
					if (under) {
						// Bump your head: stop rising, no harm done.
						body.y = b.y1 + BUNNY_H;
						body.vy = 0;
					}
				}
			}
		}
	}
	const edge = 40;
	if (body.x < edge || body.x > course.length - edge) {
		body.x = Math.max(edge, Math.min(course.length - edge, body.x));
		body.vx = 0;
	}
	if (hitTest(course, body.x, body.y, t, boxes) >= 0) ev = 'hit';
	return ev;
}

/**
 * Touch down: stop on flat ground, keep some speed on a slide.
 *
 * @param {Course} course
 * @param {Body} body
 * @returns {StepEvent}
 */
function land(course, body) {
	const sliding = !onBlock(course, body.x, body.y) && slopeAt(course, body.x) !== 0;
	body.vx = sliding ? body.vx * 0.6 : 0;
	body.vy = 0;
	body.grounded = true;
	return 'land';
}

/**
 * The first surface crossed falling from `prevY` to `y` at `x`, or Infinity.
 *
 * @param {Course} course
 * @param {number} x
 * @param {number} prevY
 * @param {number} y
 */
function landingFloor(course, x, prevY, y) {
	let best = Infinity;
	const g = groundAt(course, x);
	if (prevY <= g + 1 && y >= g) best = g;
	for (const b of course.blocks) {
		if (overTop(b, x) && prevY <= b.y0 + 1 && y >= b.y0 && b.y0 < best) best = b.y0;
	}
	return best;
}

/**
 * @typedef {object} Prediction
 * @property {{ x: number, y: number }[]} pts Arc samples for the dotted line.
 * @property {{ x: number, y: number, ok: boolean, t: number } | null} end Where
 *   the arc stops: a landing (`ok`) or a bonk; `t` is the race time it happens.
 */

/**
 * Fly a would-be jump from (x, y) launched at race time `t0` and report where
 * it ends — the dotted preview.
 *
 * @param {Course} course
 * @param {number} x
 * @param {number} y
 * @param {number} c
 * @param {number} dir
 * @param {number} t0
 * @param {number} [every] Keep every Nth point (0 = endpoints only).
 * @returns {Prediction}
 */
export function predict(course, x, y, c, dir, t0, every = 3) {
	const v = jumpVelocity(c, dir);
	/** @type {Body} */
	const body = { x, y, vx: v.vx, vy: v.vy, grounded: false };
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
