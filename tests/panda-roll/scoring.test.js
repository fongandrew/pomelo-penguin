import { describe, expect, it } from 'vitest';

import { SCORE } from '../../public/panda-roll/src/constants.js';
import {
	airBonus,
	applyPickup,
	comboMultiplier,
	finalize,
	liveScore,
	tickCombo,
	timeBonus,
} from '../../public/panda-roll/src/scoring.js';
import { makeCourse, makePlayingState } from './helpers.js';

describe('comboMultiplier', () => {
	it('starts at 1 and grows per chained pickup', () => {
		expect(comboMultiplier(0)).toBe(1);
		expect(comboMultiplier(1)).toBe(1);
		expect(comboMultiplier(2)).toBe(1 + SCORE.comboStep);
		expect(comboMultiplier(5)).toBe(1 + SCORE.comboStep * 4);
	});

	it('caps at comboMax', () => {
		expect(comboMultiplier(1000)).toBe(SCORE.comboMax);
	});
});

describe('applyPickup + tickCombo', () => {
	it('banks base value and combo bonus separately', () => {
		const state = makePlayingState(makeCourse());
		applyPickup(state, 'fruit');
		expect(state.collectBase).toBe(SCORE.values.fruit);
		expect(state.comboBonus).toBe(0); // first pickup has no multiplier
		applyPickup(state, 'food');
		expect(state.collectBase).toBe(SCORE.values.fruit + SCORE.values.food);
		expect(state.comboBonus).toBeCloseTo(SCORE.values.food * SCORE.comboStep);
	});

	it('the chain survives within the window and dies past it', () => {
		const state = makePlayingState(makeCourse());
		applyPickup(state, 'fruit');
		tickCombo(state, SCORE.comboWindow - 0.1);
		expect(state.combo.chain).toBe(1);
		applyPickup(state, 'fruit');
		expect(state.combo.chain).toBe(2);
		tickCombo(state, SCORE.comboWindow + 0.1);
		expect(state.combo.chain).toBe(0);
		expect(state.combo.multiplier).toBe(1);
		applyPickup(state, 'fruit');
		expect(state.combo.chain).toBe(1); // restarted, not resumed
	});
});

describe('time and air bonuses', () => {
	it('time bonus is continuous — faster always pays more', () => {
		expect(timeBonus(75, 60)).toBe(15 * SCORE.timeRate);
		expect(timeBonus(75, 60)).toBeGreaterThan(timeBonus(75, 61));
		expect(timeBonus(75, 75)).toBe(0);
		expect(timeBonus(75, 100)).toBe(0); // floored, never negative
	});

	it('air bonus accrues per second of air time', () => {
		expect(airBonus(4)).toBe(4 * SCORE.airRate);
		expect(airBonus(0)).toBe(0);
	});
});

describe('finalize', () => {
	it('totals the four pillars into the breakdown', () => {
		const state = makePlayingState(makeCourse({ parTime: 60 }));
		applyPickup(state, 'fruit');
		applyPickup(state, 'coin');
		state.clock = 50;
		state.airTime = 4;
		const r = finalize(state);
		expect(r.collectibles).toBe(SCORE.values.fruit + SCORE.values.coin);
		expect(r.comboBonus).toBe(Math.round(SCORE.values.coin * SCORE.comboStep));
		expect(r.timeBonus).toBe(10 * SCORE.timeRate);
		expect(r.airBonus).toBe(4 * SCORE.airRate);
		expect(r.total).toBe(r.collectibles + r.comboBonus + r.timeBonus + r.airBonus);
		expect(r.time).toBe(50);
	});

	it('liveScore shows collectibles + combo mid-run', () => {
		const state = makePlayingState(makeCourse());
		applyPickup(state, 'fruit');
		applyPickup(state, 'fruit');
		expect(liveScore(state)).toBe(Math.round(state.collectBase + state.comboBonus));
	});
});
