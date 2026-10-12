import { describe, expect, it } from 'vitest';

import { launchDist, nearestUnsearched, planHop } from '../../public/rabbit-race/src/ai.js';
import { STEP_MS } from '../../public/rabbit-race/src/constants.js';
import { fixedStep } from '../../public/rabbit-race/src/game.js';
import { predict } from '../../public/rabbit-race/src/physics.js';
import { raceState } from './helpers.js';

describe('rival brain', () => {
	it('heads for the nearest unsearched bush', () => {
		const { state } = raceState('rival');
		expect(nearestUnsearched(state, 0)).toBe(0);
		/** @type {any} */ (state.spots[0]).searched = true;
		expect(nearestUnsearched(state, 0)).toBe(1);
	});

	it('plans hops that land clean', () => {
		const { state } = raceState('rival', 3);
		for (const x of [150, 300, 900, 1500]) {
			const plan = planHop(state, x, state.course.finishX);
			if (!plan) continue;
			const p = predict(state.course, x, plan.c, plan.dir, state.t + plan.c * 1100, 0);
			expect(p.end?.ok).toBe(true);
		}
	});

	it('stands farther back for tall trees than for spikes', () => {
		const { state } = raceState('rival', 3);
		const tree = state.course.obstacles.find((o) => o.kind === 'tree');
		const spikes = state.course.obstacles.find((o) => o.kind === 'spikes');
		if (!tree || !spikes) throw new Error('seed 3 should have both');
		expect(launchDist(state.course, tree, 1)).toBeGreaterThan(
			launchDist(state.course, spikes, 1),
		);
	});

	it('finds the carrot and finishes every race on its own', () => {
		for (const seed of [1, 4, 8, 15, 25]) {
			const { state, effects } = raceState('rival', seed);
			// Park the player out of the way at the start.
			for (let i = 0; i < (150 * 1000) / STEP_MS && state.mode === 'race'; i++) {
				fixedStep(state, effects);
			}
			expect(state.mode, `seed ${seed}`).toBe('done');
			expect(state.result?.winner).toBe(1);
		}
	});

	it('takes the carrot off a player who lingers next to it', () => {
		const { state, effects } = raceState('rival');
		const me = /** @type {any} */ (state.runners[0]);
		const rival = /** @type {any} */ (state.runners[1]);
		me.x = 1100;
		rival.x = 1060;
		state.carrot = { at: 'held', x: 1100, holder: 0, guard: 0 };
		for (let i = 0; i < 120; i++) fixedStep(state, effects);
		expect(state.carrot.holder).toBe(1);
	});
});
