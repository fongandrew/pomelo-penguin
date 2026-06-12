import { describe, expect, it } from 'vitest';

import { buildCourse } from '../../public/panda-roll/src/course.js';
import { SURFACES } from '../../public/panda-roll/src/surfaces.js';
import { makePlayingState, runTicks } from './helpers.js';

describe('Bamboo Hill course data', () => {
	const course = buildCourse();

	it('has a sane envelope', () => {
		expect(course.finishZ).toBeGreaterThan(course.startZ + 100);
		expect(course.finishZ).toBeLessThan(course.length);
		expect(course.parTime).toBeGreaterThan(0);
		expect(course.drop).toBeGreaterThan(0);
	});

	it('keeps every collectible inside the playable strip', () => {
		for (const c of course.collectibles) {
			expect(Math.abs(c.x)).toBeLessThanOrEqual(course.width / 2);
			expect(c.z).toBeGreaterThan(0);
			expect(c.z).toBeLessThan(course.finishZ + 5);
		}
	});

	it('includes all three collectible tiers, fruit densest, jackpots rarest', () => {
		/** @param {string} tier */
		const count = (tier) => course.collectibles.filter((c) => c.tier === tier).length;
		expect(count('fruit')).toBeGreaterThan(count('food'));
		expect(count('fruit')).toBeGreaterThan(count('coin'));
		expect(count('envelope')).toBeLessThanOrEqual(count('coin'));
		expect(count('envelope')).toBeGreaterThanOrEqual(1);
		expect(count('coin')).toBeGreaterThanOrEqual(3);
	});

	it('only references surfaces that exist', () => {
		for (const z of course.zones) {
			expect(SURFACES[z.surface], `unknown surface ${z.surface}`).toBeDefined();
			expect(z.x1).toBeGreaterThan(z.x0);
			expect(z.z1).toBeGreaterThan(z.z0);
		}
	});

	it('offers branching surface variety at the fork (spec §5)', () => {
		const forkZones = course.zones.filter((z) => z.z0 >= 180 && z.z1 <= 300);
		expect(forkZones.some((z) => z.surface === 'ice')).toBe(true);
	});

	it('keeps obstacles and pads clear of the spawn', () => {
		for (const o of course.obstacles) expect(o.z).toBeGreaterThan(course.startZ + 10);
		for (const p of course.pads) {
			expect(p.z).toBeGreaterThan(course.startZ + 10);
			expect(p.strength).toBeGreaterThan(0);
		}
	});
});

describe('course completability', () => {
	it('a simple line-following bot reaches the finish without walking', () => {
		const state = makePlayingState(buildCourse());

		// Waypoints picking the right-hand (grass) lane and dodging the pits.
		/** @param {number} z */
		const targetX = (z) => {
			if (z < 110) return 0;
			if (z < 180) return 5; // skirt the first ramp
			if (z < 300) return 7; // right fork lane
			if (z < 345) return 0; // merge
			if (z < 372) return -1; // thread between the pits (jumping the log)
			if (z < 400) return 0;
			if (z < 470) return 7; // up the big ramp's right edge… close enough
			if (z < 540) return 10; // boost lane outside the slalom
			return 0;
		};

		const maxTicks = 240 * 120; // 240 sim-seconds at 120Hz
		for (let i = 0; i < maxTicks && state.phase === 'playing'; i++) {
			const p = state.panda;
			// steer +1 = world -x, so steer toward the waypoint with (x - target).
			const err = p.x - targetX(p.z);
			state.input.steer = Math.max(-1, Math.min(1, err / 4));
			// Hop whenever the log is coming up.
			state.input.jumpHeld = p.z > 346 && p.z < 350;
			runTicks(state, 1);
			state.events.length = 0;
		}

		expect(state.phase).toBe('finished');
		expect(state.result).not.toBeNull();
		expect(state.result && state.result.total).toBeGreaterThan(0);
	});
});
