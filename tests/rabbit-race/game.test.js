import { describe, expect, it } from 'vitest';

import {
	CHARGE_TIME,
	GROUND_Y,
	HURT_MS,
	START_X,
	STEP_MS,
} from '../../public/rabbit-race/src/constants.js';
import { dropX, respawnAt } from '../../public/rabbit-race/src/course.js';
import {
	bonk,
	doJump,
	endCharge,
	fixedStep,
	player,
	playerAction,
	startCharge,
	startRace,
	update,
} from '../../public/rabbit-race/src/game.js';
import { predict } from '../../public/rabbit-race/src/physics.js';
import { createInitialState } from '../../public/rabbit-race/src/state.js';
import { raceState, stubEffects } from './helpers.js';

/** @param {import('../../public/rabbit-race/src/state.js').State} state */
function holdCarrot(state) {
	state.contest.carrot = { at: 'held', x: 0, holder: 0, since: -Infinity };
}

/**
 * @param {import('../../public/rabbit-race/src/state.js').State} state
 * @param {number} x
 */
function dropAt(state, x) {
	state.contest.carrot = { at: 'ground', x, holder: -1, since: -Infinity };
}

/**
 * @param {import('../../public/rabbit-race/src/state.js').State} state
 * @param {import('../../public/rabbit-race/src/ui.js').Effects} effects
 * @param {number} ms
 */
function run(state, effects, ms) {
	for (let t = 0; t < ms && state.mode === 'race'; t += STEP_MS) fixedStep(state, effects);
}

describe('startRace', () => {
	it('builds the player, bushes and a hidden carrot, then counts down to go', () => {
		const state = createInitialState(1, { type: 'patches', outfit: 'outfit4' });
		const effects = stubEffects();
		startRace(state, effects, 99);
		expect(state.mode).toBe('countdown');
		expect(state.runners).toHaveLength(1);
		expect(state.runners[0]?.look).toEqual({ type: 'patches', outfit: 'outfit4' });
		expect(state.contest.searched).toHaveLength(state.course.spots.length);
		expect(state.contest.carrot.at).toBe('hidden');
		update(state, 3100, effects);
		expect(state.mode).toBe('race');
		expect(effects.setCountdown).toHaveBeenLastCalledWith('Go!');
	});
});

describe('hopping', () => {
	it('holding charges up and releasing jumps; the bunny lands farther along', () => {
		const { state, effects } = raceState();
		const me = player(state);
		expect(startCharge(state, me, 1)).toBe(true);
		run(state, effects, CHARGE_TIME * 0.3);
		expect(me.charge?.c).toBeGreaterThan(0.25);
		endCharge(state, me, effects);
		expect(me.grounded).toBe(false);
		run(state, effects, 1000);
		expect(me.grounded).toBe(true);
		expect(me.x).toBeGreaterThan(START_X + 60);
		expect(effects.play).toHaveBeenCalledWith('jump');
	});

	it('a cancelled charge does not jump', () => {
		const { state, effects } = raceState();
		const me = player(state);
		startCharge(state, me, 1);
		if (me.charge) me.charge.cancel = true;
		endCharge(state, me, effects);
		expect(me.grounded).toBe(true);
		expect(me.x).toBe(START_X);
	});

	it("can't charge mid-air", () => {
		const { state, effects } = raceState();
		const me = player(state);
		doJump(state, me, effects, 0.5, 1);
		expect(startCharge(state, me, 1)).toBe(false);
	});
});

describe('bonks', () => {
	it('hopping onto spikes bonks, then snaps back to the start', () => {
		const { state, effects } = raceState();
		const me = player(state);
		const spikes = /** @type {any} */ (state.course.obstacles[0]);
		me.x = spikes.x0 - 40;
		doJump(state, me, effects, 0, 1);
		run(state, effects, 500);
		expect(me.hurtMs).toBeGreaterThan(0);
		run(state, effects, HURT_MS + 50);
		expect(me.x).toBe(START_X);
		expect(me.y).toBe(GROUND_Y);
		expect(me.invulnMs).toBeGreaterThan(0);
	});

	it('goes back one obstacle and drops the carrot in front of the missed one', () => {
		const { state, effects } = raceState();
		const me = player(state);
		holdCarrot(state);
		bonk(state, effects, me, 3);
		expect(state.contest.carrot).toMatchObject({
			at: 'ground',
			x: dropX(state.course, 3),
			holder: -1,
		});
		run(state, effects, HURT_MS + 50);
		expect(me).toMatchObject(respawnAt(state.course, 3));
	});
});

describe('dropped carrot', () => {
	it('landing right on it picks it up without a tap', () => {
		const { state, effects } = raceState();
		const me = player(state);
		const target = predict(state.course, me.x, me.y, 0.3, 1, 0, 0).end;
		if (!target) throw new Error('no landing');
		dropAt(state, target.x + 10);
		doJump(state, me, effects, 0.3, 1);
		run(state, effects, 1000);
		expect(me.grounded).toBe(true);
		expect(state.contest.carrot).toMatchObject({ at: 'held', holder: 0 });
	});

	it('a landing farther off leaves it on the ground', () => {
		const { state, effects } = raceState();
		const me = player(state);
		const target = predict(state.course, me.x, me.y, 0.3, 1, 0, 0).end;
		if (!target) throw new Error('no landing');
		dropAt(state, target.x + 60);
		doJump(state, me, effects, 0.3, 1);
		run(state, effects, 1000);
		expect(state.contest.carrot.at).toBe('ground');
	});
});

describe('the action key', () => {
	it('searches the nearest bush in reach', () => {
		const { state, effects } = raceState();
		const me = player(state);
		me.x = /** @type {any} */ (state.course.spots[0]).x - 50;
		me.y = /** @type {any} */ (state.course.spots[0]).y;
		expect(playerAction(state, effects)).toBe(true);
		expect(state.contest.searched[0]).toBe(true);
	});

	it('does nothing out in the open', () => {
		const { state, effects } = raceState();
		expect(playerAction(state, effects)).toBe(false);
	});
});

describe('finishing', () => {
	it("crossing without the carrot doesn't count", () => {
		const { state, effects } = raceState();
		const me = player(state);
		me.x = state.course.finishX + 10;
		run(state, effects, 50);
		expect(state.mode).toBe('race');
		expect(state.warnedFinish).toBe(true);
	});

	it('crossing with the carrot wins and records a solo best', () => {
		const { state, effects } = raceState();
		const me = player(state);
		state.t = 42000;
		holdCarrot(state);
		me.x = state.course.finishX + 1;
		run(state, effects, 20);
		expect(state.mode).toBe('done');
		expect(state.result).toMatchObject({ winner: 0, best: true });
		expect(state.bestSolo).toBeCloseTo(42000 + STEP_MS);
		expect(effects.saveBest).toHaveBeenCalled();
		expect(effects.showEndCard).toHaveBeenCalled();
	});
});
