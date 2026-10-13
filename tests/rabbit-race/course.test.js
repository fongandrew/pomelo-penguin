import { describe, expect, it } from 'vitest';

import {
	GRAVITY,
	GROUND_Y,
	JUMP_VY,
	PIT_LIP,
	SMASHER_LIFT,
	START_X,
} from '../../public/rabbit-race/src/constants.js';
import {
	BUSH_COUNT,
	dropX,
	generateCourse,
	groundAt,
	MAX_RAISE,
	nextObstacle,
	OBSTACLE_COUNT,
	obstacleBoxes,
	obstaclesPassed,
	pitAt,
	respawnAt,
	segAt,
	slopeAt,
	smasherLift,
	TILE,
} from '../../public/rabbit-race/src/course.js';

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

describe('generateCourse', () => {
	it('is a pure function of the seed', () => {
		expect(generateCourse(42)).toEqual(generateCourse(42));
		expect(generateCourse(42)).not.toEqual(generateCourse(43));
	});

	it('lays out sorted obstacles with room between them', () => {
		for (const seed of SEEDS) {
			const c = generateCourse(seed);
			expect(c.obstacles).toHaveLength(OBSTACLE_COUNT);
			expect(c.obstacles[0]?.kind).toBe('spikes');
			expect(c.obstacles[0]?.x0).toBeGreaterThan(START_X + 200);
			for (let i = 1; i < c.obstacles.length; i++) {
				const a = /** @type {any} */ (c.obstacles[i - 1]);
				const b = /** @type {any} */ (c.obstacles[i]);
				expect(b.x0 - a.x1).toBeGreaterThanOrEqual(240);
				expect(b.kind).not.toBe(a.kind);
			}
			expect(c.finishX).toBeGreaterThan(/** @type {any} */ (c.obstacles.at(-1)).x1);
			expect(c.length).toBeGreaterThan(c.finishX);
		}
	});

	it('builds one gap-free ground line that stays within climbing height', () => {
		const apex = (JUMP_VY[1] * JUMP_VY[1]) / (2 * GRAVITY);
		for (const seed of SEEDS) {
			const c = generateCourse(seed);
			expect(c.ground[0]?.x0).toBe(0);
			expect(c.ground.at(-1)?.x1).toBe(c.length);
			for (let i = 0; i < c.ground.length; i++) {
				const s = /** @type {any} */ (c.ground[i]);
				expect(s.x1).toBeGreaterThan(s.x0);
				expect(Math.min(s.y0, s.y1)).toBeGreaterThanOrEqual(GROUND_Y - MAX_RAISE);
				expect(Math.max(s.y0, s.y1)).toBeLessThanOrEqual(GROUND_Y);
				const next = c.ground[i + 1];
				if (!next) continue;
				expect(next.x0).toBe(s.x1);
				// Any step up is one a full hop can clear.
				expect(s.y1 - next.y0).toBeLessThan(apex - 40);
			}
			// Slides are gentle enough to hop up or ride down.
			for (const s of c.ground) {
				if (s.y0 === s.y1) continue;
				expect(Math.abs(s.y1 - s.y0) / (s.x1 - s.x0)).toBeLessThan(0.5);
			}
			// Hazards sit on flat ground; trees and platforms are reachable.
			for (const ob of c.obstacles) expect(groundAt(c, ob.x0 - 1)).toBe(ob.y);
			for (const b of c.blocks)
				expect(groundAt(c, (b.x0 + b.x1) / 2) - b.y0).toBeLessThan(apex);
		}
	});

	it('has hills, slides, trees and platforms across a handful of seeds', () => {
		const seen = new Set();
		for (const seed of SEEDS.slice(0, 10)) {
			const c = generateCourse(seed);
			if (c.ground.some((s) => s.y1 > s.y0)) seen.add('slide');
			if (c.ground.some((s) => s.y1 < s.y0)) seen.add('backslide');
			if (c.ground.some((s) => s.y1 - s.y0 >= 3 * TILE)) seen.add('big slide');
			if (c.ground.some((s) => s.y0 <= GROUND_Y - 4 * TILE)) seen.add('big hill');
			if (c.ground.some((s) => s.y0 < GROUND_Y)) seen.add('raised');
			for (const b of c.blocks) seen.add(b.kind);
		}
		expect([...seen].sort()).toEqual([
			'backslide',
			'big hill',
			'big slide',
			'platform',
			'raised',
			'slide',
			'tree',
		]);
	});

	it('hides the carrot in a bush or tree (never the first), or leaves it out in the open', () => {
		let open = 0;
		for (const seed of SEEDS) {
			const c = generateCourse(seed);
			const bushes = c.spots.filter((s) => s.kind === 'bush');
			const trees = c.spots.filter((s) => s.kind === 'tree');
			expect(bushes).toHaveLength(BUSH_COUNT);
			expect(trees).toHaveLength(c.blocks.filter((b) => b.kind === 'tree').length);
			expect(c.spots.filter((s) => s.kind === 'open').length).toBeLessThanOrEqual(1);
			for (let i = 1; i < c.spots.length; i++) {
				expect(/** @type {any} */ (c.spots[i]).x).toBeGreaterThanOrEqual(
					/** @type {any} */ (c.spots[i - 1]).x,
				);
			}
			const spot = /** @type {any} */ (c.spots[c.carrotSpot]);
			if (spot.kind === 'open') open++;
			else expect(c.carrotSpot).toBeGreaterThanOrEqual(1);
			// Bushes sit on flat ground, clear of every obstacle.
			for (const s of bushes) {
				expect(slopeAt(c, s.x)).toBe(0);
				expect(groundAt(c, s.x)).toBe(s.y);
				for (const ob of c.obstacles)
					expect(s.x < ob.x0 - 60 || s.x > ob.x1 + 60).toBe(true);
			}
		}
		expect(open).toBeGreaterThan(0);
		expect(open).toBeLessThan(SEEDS.length / 2);
	});
});

describe('moving parts', () => {
	const smasher = {
		kind: /** @type {const} */ ('smasher'),
		x0: 0,
		x1: 64,
		y: GROUND_Y,
		period: 3000,
		phase: 0,
	};

	it('smashers wait up, slam down, rest, and rise again', () => {
		expect(smasherLift(smasher, 0)).toBe(SMASHER_LIFT);
		expect(smasherLift(smasher, 0.5 * 3000)).toBe(0);
		const rising = smasherLift(smasher, 0.84 * 3000);
		expect(rising).toBeGreaterThan(0);
		expect(rising).toBeLessThan(SMASHER_LIFT);
		expect(smasherLift(smasher, 3000)).toBe(SMASHER_LIFT);
	});

	it("a smasher's hurt box follows its lift and the ground it stands on", () => {
		const [up] = obstacleBoxes(smasher, 0);
		const [down] = obstacleBoxes(smasher, 1500);
		expect(up?.y1).toBeCloseTo(GROUND_Y - SMASHER_LIFT);
		expect(down?.y1).toBe(GROUND_Y);
		const [high] = obstacleBoxes({ ...smasher, y: GROUND_Y - 96 }, 1500);
		expect(high?.y1).toBe(GROUND_Y - 96);
	});
});

describe('course queries', () => {
	const c = generateCourse(5);
	const pit = c.obstacles.find((o) => o.kind === 'fire' || o.kind === 'water');

	it('pitAt treats the lips as solid ground', () => {
		if (!pit) throw new Error('seed 5 should have a pit');
		expect(pitAt(c, (pit.x0 + pit.x1) / 2)).toBe(pit);
		expect(pitAt(c, pit.x0 + PIT_LIP - 1)).toBeNull();
		expect(pitAt(c, pit.x1 - PIT_LIP + 1)).toBeNull();
		expect(groundAt(c, (pit.x0 + pit.x1) / 2)).toBe(Infinity);
		expect(segAt(c, (pit.x0 + pit.x1) / 2).pit).toBe(true);
	});

	it('interpolates slides', () => {
		const s = c.ground.find((g) => g.y1 > g.y0);
		if (!s) throw new Error('seed 5 should have a slide');
		const mid = (s.x0 + s.x1) / 2;
		expect(groundAt(c, mid)).toBeCloseTo((s.y0 + s.y1) / 2);
		expect(slopeAt(c, mid)).toBeCloseTo((s.y1 - s.y0) / (s.x1 - s.x0));
	});

	it('respawns one obstacle back and drops the carrot before the missed one', () => {
		const ob1 = /** @type {any} */ (c.obstacles[1]);
		const ob2 = /** @type {any} */ (c.obstacles[2]);
		expect(respawnAt(c, 0)).toEqual({ x: START_X, y: GROUND_Y });
		const back = respawnAt(c, 2);
		expect(back.x).toBeLessThan(ob1.x0);
		expect(back.x).toBeGreaterThan(/** @type {any} */ (c.obstacles[0]).x1);
		expect(back.y).toBe(groundAt(c, back.x));
		expect(dropX(c, 2)).toBeLessThan(ob2.x0);
		expect(dropX(c, 2)).toBeGreaterThan(ob1.x1);
	});

	it('finds the next obstacle in either direction and counts progress', () => {
		const ob1 = /** @type {any} */ (c.obstacles[1]);
		const between = ob1.x1 + 50;
		expect(nextObstacle(c, between, 1)).toBe(2);
		expect(nextObstacle(c, between, -1)).toBe(1);
		expect(obstaclesPassed(c, between)).toBe(2);
		expect(nextObstacle(c, c.finishX, 1)).toBe(-1);
	});
});
