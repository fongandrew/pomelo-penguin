import { describe, expect, it } from 'vitest';

import {
	GROUND_Y,
	PIT_LIP,
	SMASHER_LIFT,
	START_X,
} from '../../public/rabbit-race/src/constants.js';
import {
	dropX,
	generateCourse,
	nextObstacle,
	OBSTACLE_COUNT,
	obstacleBoxes,
	obstaclesPassed,
	pitAt,
	respawnX,
	smasherLift,
	SPOT_COUNT,
} from '../../public/rabbit-race/src/course.js';

describe('generateCourse', () => {
	it('is a pure function of the seed', () => {
		expect(generateCourse(42)).toEqual(generateCourse(42));
		expect(generateCourse(42)).not.toEqual(generateCourse(43));
	});

	it('lays out sorted, non-overlapping obstacles with room between them', () => {
		for (let seed = 1; seed < 40; seed++) {
			const c = generateCourse(seed);
			expect(c.obstacles).toHaveLength(OBSTACLE_COUNT);
			expect(c.obstacles[0]?.kind).toBe('spikes');
			expect(c.obstacles[0]?.x0).toBeGreaterThan(START_X + 200);
			for (let i = 1; i < c.obstacles.length; i++) {
				const a = c.obstacles[i - 1];
				const b = c.obstacles[i];
				if (!a || !b) throw new Error('missing obstacle');
				expect(b.x0 - a.x1).toBeGreaterThanOrEqual(270);
				expect(b.kind).not.toBe(a.kind);
			}
			expect(c.finishX).toBeGreaterThan(/** @type {any} */ (c.obstacles.at(-1)).x1);
			expect(c.length).toBeGreaterThan(c.finishX);
		}
	});

	it('hides the carrot in one of the bushes, never the first', () => {
		for (let seed = 1; seed < 40; seed++) {
			const c = generateCourse(seed);
			expect(c.spots).toHaveLength(SPOT_COUNT);
			expect(c.carrotSpot).toBeGreaterThanOrEqual(1);
			expect(c.carrotSpot).toBeLessThan(SPOT_COUNT);
			// Bushes sit on flat ground, clear of every obstacle.
			for (const x of c.spots) {
				for (const ob of c.obstacles) expect(x < ob.x0 - 60 || x > ob.x1 + 60).toBe(true);
			}
		}
	});
});

describe('moving parts', () => {
	const smasher = {
		kind: /** @type {const} */ ('smasher'),
		x0: 0,
		x1: 64,
		h: 0,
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

	it("a smasher's hurt box follows its lift", () => {
		const [up] = obstacleBoxes(smasher, 0);
		const [down] = obstacleBoxes(smasher, 1500);
		expect(up?.y1).toBeCloseTo(GROUND_Y - SMASHER_LIFT);
		expect(down?.y1).toBe(GROUND_Y);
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
	});

	it('respawns one obstacle back and drops the carrot before the missed one', () => {
		const ob1 = c.obstacles[1];
		const ob2 = c.obstacles[2];
		if (!ob1 || !ob2) throw new Error('missing obstacle');
		expect(respawnX(c, 0)).toBe(START_X);
		expect(respawnX(c, 2)).toBeLessThan(ob1.x0);
		expect(respawnX(c, 2)).toBeGreaterThan(/** @type {any} */ (c.obstacles[0]).x1);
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
