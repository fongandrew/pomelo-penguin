import { describe, expect, it } from 'vitest';

import {
	BUNNY_HW,
	GROUND_Y,
	JUMP_VX,
	JUMP_VY,
	SMASHER_BLOCK_H,
	SMASHER_LIFT,
	STEP_MS,
} from '../../public/rabbit-race/src/constants.js';
import { generateCourse } from '../../public/rabbit-race/src/course.js';
import {
	floorBelow,
	hitTest,
	jumpVelocity,
	predict,
	step,
} from '../../public/rabbit-race/src/physics.js';

/** @typedef {import('../../public/rabbit-race/src/course.js').Course} Course */
/** @typedef {import('../../public/rabbit-race/src/course.js').Obstacle} Obstacle */
/** @typedef {import('../../public/rabbit-race/src/course.js').Seg} Seg */
/** @typedef {import('../../public/rabbit-race/src/course.js').Block} Block */
/** @typedef {import('../../public/rabbit-race/src/physics.js').Body} Body */

/**
 * A hand-built course: flat ground at GROUND_Y except where `ground` says
 * otherwise (segments must be sorted and inside 0..5000), plus hazards/blocks.
 *
 * @param {{ obstacles?: Obstacle[], ground?: Seg[], blocks?: Block[] }} parts
 * @returns {Course}
 */
function course({ obstacles = [], ground = [], blocks = [] }) {
	/** @type {Seg[]} */
	const segs = [];
	let x = 0;
	const custom = [
		...ground,
		...obstacles
			.filter((o) => o.kind === 'fire' || o.kind === 'water')
			.map((o) => ({ x0: o.x0, x1: o.x1, y0: o.y, y1: o.y, pit: true })),
	].sort((a, b) => a.x0 - b.x0);
	for (const s of custom) {
		if (s.x0 > x) segs.push({ x0: x, x1: s.x0, y0: GROUND_Y, y1: GROUND_Y, pit: false });
		segs.push(s);
		x = s.x1;
	}
	segs.push({ x0: x, x1: 5000, y0: GROUND_Y, y1: GROUND_Y, pit: false });
	return {
		seed: 0,
		ground: segs,
		blocks,
		obstacles,
		spots: [],
		carrotSpot: 0,
		finishX: 4000,
		length: 5000,
	};
}

/**
 * @param {ObstacleKindLike} kind
 * @param {number} x0
 * @param {number} x1
 * @param {number} [period]
 * @returns {Obstacle}
 */
function hazard(kind, x0, x1, period = 0) {
	return { kind, x0, x1, y: GROUND_Y, period, phase: 0 };
}
/** @typedef {Obstacle['kind']} ObstacleKindLike */

/**
 * Step a body until `done` or `n` steps pass; returns the last event.
 *
 * @param {Course} c
 * @param {Body} body
 * @param {(ev: string) => boolean} done
 * @param {number} [n]
 */
function run(c, body, done, n = 600) {
	let ev = 'none';
	for (let i = 1; i <= n; i++) {
		ev = step(c, body, i * STEP_MS);
		if (done(ev)) break;
	}
	return ev;
}

describe('jumpVelocity', () => {
	it('interpolates by charge and clamps', () => {
		expect(jumpVelocity(0, 1)).toEqual({ vx: JUMP_VX[0], vy: -JUMP_VY[0] });
		expect(jumpVelocity(1, -1)).toEqual({ vx: -JUMP_VX[1], vy: -JUMP_VY[1] });
		expect(jumpVelocity(5, 1)).toEqual(jumpVelocity(1, 1));
	});
});

describe('predict', () => {
	it('lands farther with more charge on open ground', () => {
		const c = course({});
		const small = predict(c, 500, GROUND_Y, 0, 1, 0);
		const big = predict(c, 500, GROUND_Y, 1, 1, 0);
		expect(small.end?.ok).toBe(true);
		expect(big.end?.ok).toBe(true);
		expect(/** @type {any} */ (big.end).x).toBeGreaterThan(
			/** @type {any} */ (small.end).x + 300,
		);
		expect(predict(c, 500, GROUND_Y, 0.5, -1, 0).end?.x).toBeLessThan(500);
	});

	it('flags a hop that lands on spikes, and clears them with enough charge', () => {
		const c = course({ obstacles: [hazard('spikes', 600, 690)] });
		expect(predict(c, 540, GROUND_Y, 0, 1, 0).end?.ok).toBe(false);
		const clear = predict(c, 540, GROUND_Y, 0.6, 1, 0).end;
		expect(clear?.ok).toBe(true);
		expect(clear?.x).toBeGreaterThan(690);
	});

	it('falls into a water pit', () => {
		const c = course({ obstacles: [hazard('water', 600, 900)] });
		const p = predict(c, 560, GROUND_Y, 0.3, 1, 0);
		expect(p.end?.ok).toBe(false);
		expect(p.end?.y).toBeGreaterThan(GROUND_Y);
		expect(hitTest(c, 750, GROUND_Y + 40, 0)).toBe(0);
	});

	it('times smashers: the same hop is fine while it is up and a bonk while it slams', () => {
		const c = course({ obstacles: [hazard('smasher', 600, 664, 3000)] });
		expect(predict(c, 560, GROUND_Y, 0.15, 1, 0).end?.ok).toBe(true);
		expect(predict(c, 560, GROUND_Y, 0.15, 1, 1300).end?.ok).toBe(false);
	});

	it("a raised smasher's top is spiky too: landing on it bonks", () => {
		const c = course({ obstacles: [hazard('smasher', 600, 664, 3000)] });
		const top = GROUND_Y - SMASHER_LIFT - SMASHER_BLOCK_H;
		// Drop straight onto it while it waits at the top of its swing.
		const body = { x: 632, y: top - 60, vx: 0, vy: 0, grounded: false };
		expect(run(c, body, (ev) => ev !== 'none')).toBe('hit');
		expect(body.y).toBeLessThan(top + 5);
		// And brushing its side does too.
		expect(hitTest(c, 600 - BUNNY_HW - 2, top + 30, 0)).toBe(0);
	});

	it('lands on a raised step from below', () => {
		const top = GROUND_Y - 96;
		const c = course({ ground: [{ x0: 700, x1: 1100, y0: top, y1: top, pit: false }] });
		const end = predict(c, 600, GROUND_Y, 0.8, 1, 0).end;
		expect(end?.ok).toBe(true);
		expect(end?.y).toBe(top);
	});
});

describe('step', () => {
	it('lands a falling body on the grass and stops it', () => {
		const c = generateCourse(1);
		const body = { x: 200, y: GROUND_Y - 50, vx: 100, vy: 0, grounded: false };
		expect(run(c, body, (ev) => ev === 'land')).toBe('land');
		expect(body).toMatchObject({ y: GROUND_Y, vx: 0, vy: 0, grounded: true });
	});

	it('bounces off a wall that is too tall to step up', () => {
		const top = GROUND_Y - 96;
		const c = course({ ground: [{ x0: 700, x1: 1100, y0: top, y1: top, pit: false }] });
		// A low, fast hop straight into the step's face.
		const body = { x: 640, y: GROUND_Y, vx: 500, vy: -200, grounded: false };
		run(c, body, (ev) => ev === 'land');
		expect(body.x).toBeLessThan(700);
		expect(body.y).toBe(GROUND_Y);
	});

	it('trees are solid: bounce off the trunk, harmlessly, or stand on top', () => {
		/** @type {Block} */
		const tree = { kind: 'tree', x0: 680, y0: GROUND_Y - 130, x1: 720, y1: GROUND_Y };
		const c = course({ blocks: [tree] });
		const body = { x: 620, y: GROUND_Y, vx: 500, vy: -300, grounded: false };
		/** @type {string[]} */
		const events = [];
		run(c, body, (ev) => (events.push(ev), ev === 'land'));
		expect(events).not.toContain('hit');
		expect(body.x).toBeLessThan(680);
		expect(body.vx).toBe(0);

		const onTop = { x: 700, y: tree.y0 - 30, vx: 0, vy: 0, grounded: false };
		run(c, onTop, (ev) => ev === 'land');
		expect(onTop).toMatchObject({ y: tree.y0, grounded: true });
		expect(floorBelow(c, 700, tree.y0)).toBe(tree.y0);
	});

	it('bumps its head on a platform and lands on top of it from the side', () => {
		/** @type {Block} */
		const plat = { kind: 'platform', x0: 600, y0: GROUND_Y - 120, x1: 760, y1: GROUND_Y - 94 };
		const c = course({ blocks: [plat] });
		const under = { x: 680, y: GROUND_Y, vx: 0, vy: -900, grounded: false };
		let top = under.y;
		run(c, under, (ev) => ((top = Math.min(top, under.y)), ev === 'land'));
		expect(top).toBeGreaterThanOrEqual(plat.y1 + 40);
		expect(under.y).toBe(GROUND_Y);

		const end = predict(c, 450, GROUND_Y, 0.65, 1, 0).end;
		expect(end).toMatchObject({ ok: true, y: plat.y0 });
	});

	it('slides downhill, picking up speed, and can slide right into a hazard', () => {
		const top = GROUND_Y - 96;
		const c = course({
			ground: [
				{ x0: 0, x1: 400, y0: top, y1: top, pit: false },
				{ x0: 400, x1: 640, y0: top, y1: GROUND_Y, pit: false },
			],
			obstacles: [hazard('spikes', 700, 790)],
		});
		const body = { x: 420, y: groundAtSlide(420), vx: 0, vy: 0, grounded: true };
		let fastest = 0;
		const ev = run(c, body, (e) => ((fastest = Math.max(fastest, body.vx)), e === 'hit'));
		expect(fastest).toBeGreaterThan(300);
		expect(ev).toBe('hit');

		/** @param {number} x */
		function groundAtSlide(x) {
			return top + ((x - 400) / 240) * 96;
		}
	});

	it('a backward slide carries you back down; a big enough hop gets you up it', () => {
		const top = GROUND_Y - 96;
		const c = course({
			ground: [
				{ x0: 600, x1: 840, y0: GROUND_Y, y1: top, pit: false },
				{ x0: 840, x1: 1100, y0: top, y1: top, pit: false },
			],
		});
		// Land halfway up: slide back to the bottom and stop on the flat.
		const body = { x: 720, y: GROUND_Y - 60, vx: 0, vy: 0, grounded: false };
		run(c, body, () => false, 500);
		expect(body.grounded).toBe(true);
		expect(body.vx).toBe(0);
		expect(body.x).toBeLessThan(600);
		expect(body.y).toBe(GROUND_Y);
		// A full hop from the bottom clears it to the flat top.
		const end = predict(c, 560, GROUND_Y, 0.9, 1, 0).end;
		expect(end).toMatchObject({ ok: true, y: top });
	});

	it('comes to rest on flat ground after a slide with nothing in the way', () => {
		const top = GROUND_Y - 48;
		const c = course({
			ground: [
				{ x0: 0, x1: 400, y0: top, y1: top, pit: false },
				{ x0: 400, x1: 520, y0: top, y1: GROUND_Y, pit: false },
			],
		});
		const body = { x: 410, y: top + 4, vx: 0, vy: 0, grounded: true };
		run(c, body, () => false, 400);
		expect(body).toMatchObject({ vx: 0, y: GROUND_Y, grounded: true });
		expect(body.x).toBeGreaterThan(520);
	});
});
