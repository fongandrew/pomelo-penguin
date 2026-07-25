import Matter from 'matter-js';
import { describe, expect, it } from 'vitest';

import {
	INVULN_MS,
	ISLAND_TOP_Y,
	JUMP_VX,
	JUMP_VY,
	WATER_Y,
} from '../../public/hamster-islands/src/constants.js';
import {
	clampCamX,
	clampCamY,
	doJump,
	endCharge,
	fallbackIsland,
	restartLevel,
	selectLevel,
	update,
} from '../../public/hamster-islands/src/game.js';
import { LEVELS } from '../../public/hamster-islands/src/levels.js';
import { createInitialState } from '../../public/hamster-islands/src/state.js';
import { islandPerch } from '../../public/hamster-islands/src/world.js';
import { makeWorld, stubEffects } from './helpers.js';

/** @typedef {import('../../public/hamster-islands/src/state.js').State} State */
/** @typedef {import('../../public/hamster-islands/src/ui.js').Effects} Effects */

const DT = 16.666;

/**
 * Step the game until `done` reports true or the frame budget runs out.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {() => boolean} done
 * @param {number} [frames]
 */
function runUntil(state, effects, done, frames = 240) {
	for (let i = 1; i <= frames && !done(); i++) {
		update(state, DT, i * DT, effects);
	}
}

describe('falling in the ocean', () => {
	it('respawns the hamster on his checkpoint island with a grace blink', () => {
		const { state, ham } = makeWorld(0);
		const fx = stubEffects();
		// Dunk him in open water between the first two islands.
		Matter.Body.setPosition(ham, { x: 350, y: WATER_Y + 100 });
		Matter.Body.setVelocity(ham, { x: 0, y: 0 });
		update(state, DT, 0, fx);
		const perch = islandPerch(state, 0);
		expect(ham.position.x).toBe(perch.x);
		expect(ham.position.y).toBe(perch.y);
		expect(state.invuln).toBe(INVULN_MS);
		expect(fx.play).toHaveBeenCalledWith('splash');
		expect(fx.toast).toHaveBeenCalled();
		expect(state.mode).toBe('play');
		expect(state.checkpoint).toBe(0);
	});

	it('voids any in-flight charge or drag on respawn', () => {
		const { state, ham } = makeWorld(0);
		const fx = stubEffects();
		state.charging = { dir: 1, btn: null, start: 0, c: 0.5, cancel: false };
		Matter.Body.setPosition(ham, { x: 350, y: WATER_Y + 100 });
		update(state, DT, 0, fx);
		expect(state.charging).toBeNull();
		expect(state.drag).toBeNull();
	});
});

describe('checkpoints', () => {
	it('advances the checkpoint when the hamster lands on a farther island', () => {
		const { state, ham } = makeWorld(0);
		const fx = stubEffects();
		const isle1 =
			/** @type {import('../../public/hamster-islands/src/levels.js').IslandSpec} */ (
				state.level.islands[1]
			);
		Matter.Body.setPosition(ham, { x: isle1.x, y: ISLAND_TOP_Y - 60 });
		Matter.Body.setVelocity(ham, { x: 0, y: 0 });
		runUntil(state, fx, () => state.checkpoint === 1);
		expect(state.checkpoint).toBe(1);
		expect(state.mode).toBe('play');
		expect(fx.play).toHaveBeenCalledWith('checkpoint');
	});
});

describe('winning', () => {
	it('enters won mode when the hamster lands on the finish island', () => {
		const { state, ham } = makeWorld(0);
		const fx = stubEffects();
		const last =
			/** @type {import('../../public/hamster-islands/src/levels.js').IslandSpec} */ (
				state.level.islands[state.level.islands.length - 1]
			);
		Matter.Body.setPosition(ham, { x: last.x, y: ISLAND_TOP_Y - 60 });
		Matter.Body.setVelocity(ham, { x: 0, y: 0 });
		runUntil(state, fx, () => state.mode === 'won');
		expect(state.mode).toBe('won');
		expect(fx.play).toHaveBeenCalledWith('win');
		expect(fx.showEndCard).toHaveBeenCalledWith(state);
		expect(state.sparkles.length).toBeGreaterThan(0);
	});
});

describe('jumping', () => {
	it('launches with min velocity at zero charge and max at full charge', () => {
		const { state, ham } = makeWorld(0);
		const fx = stubEffects();
		state.coyote = 100;
		doJump(state, fx, 0, 1);
		expect(ham.velocity.x).toBeCloseTo(JUMP_VX[0], 5);
		expect(ham.velocity.y).toBeCloseTo(-JUMP_VY[0], 5);
		expect(state.coyote).toBe(0);
		expect(fx.play).toHaveBeenCalledWith('jump');

		state.coyote = 100;
		doJump(state, fx, 1, -1);
		expect(ham.velocity.x).toBeCloseTo(-JUMP_VX[1], 5);
		expect(ham.velocity.y).toBeCloseTo(-JUMP_VY[1], 5);
	});

	it('does nothing when airborne (no coyote time left)', () => {
		const { state, ham } = makeWorld(0);
		const fx = stubEffects();
		state.coyote = 0;
		Matter.Body.setVelocity(ham, { x: 0, y: 0 });
		doJump(state, fx, 1, 1);
		expect(ham.velocity.x).toBe(0);
		expect(ham.velocity.y).toBe(0);
		expect(fx.play).not.toHaveBeenCalled();
	});

	it('endCharge jumps on release but not when cancelled', () => {
		const { state, ham } = makeWorld(0);
		const fx = stubEffects();
		state.coyote = 100;
		state.charging = { dir: 1, btn: null, start: 0, c: 0.5, cancel: false };
		endCharge(state, fx);
		expect(state.charging).toBeNull();
		expect(ham.velocity.y).toBeLessThan(0);

		Matter.Body.setVelocity(ham, { x: 0, y: 0 });
		state.coyote = 100;
		state.charging = { dir: 1, btn: null, start: 0, c: 0.5, cancel: true };
		endCharge(state, fx);
		expect(state.charging).toBeNull();
		expect(ham.velocity.x).toBe(0);
		expect(ham.velocity.y).toBe(0);
	});
});

describe('selectLevel / restartLevel', () => {
	it('builds the picked level and enters play mode with a fresh tray', () => {
		const state = createInitialState(0);
		const fx = stubEffects();
		selectLevel(state, fx, 2);
		expect(state.levelIndex).toBe(2);
		expect(state.level.id).toBe('southern');
		expect(state.mode).toBe('play');
		expect(state.engine).not.toBeNull();
		expect(state.inv).toEqual(LEVELS[2]?.kit);
		expect(fx.setLevelLabel).toHaveBeenCalledWith(state.level.label);
		expect(fx.toast).toHaveBeenCalledWith(state.level.intro, 4200);
	});

	it('ignores an out-of-range level index', () => {
		const state = createInitialState(0);
		const fx = stubEffects();
		selectLevel(state, fx, 99);
		expect(state.levelIndex).toBe(0);
		expect(state.mode).toBe('select');
	});

	it('restartLevel resets checkpoint and inventory for the same level', () => {
		const { state } = makeWorld(1);
		const fx = stubEffects();
		state.checkpoint = 3;
		state.inv = { plank: 1 };
		restartLevel(state, fx);
		expect(state.levelIndex).toBe(1);
		expect(state.checkpoint).toBe(0);
		expect(state.inv).toEqual(LEVELS[1]?.kit);
		expect(state.mode).toBe('play');
	});
});

describe('camera clamp', () => {
	it('clamps the camera inside the world', () => {
		const { state } = makeWorld(0);
		expect(clampCamX(state, -500)).toBe(0);
		expect(clampCamX(state, 1e9)).toBe(state.level.worldW - 1100);
	});

	it('follows the view window, not the fixed logical size', () => {
		const { state } = makeWorld(0);
		// A landscape phone widens the view: the right edge stops sooner so the
		// camera can never show past the end of the world.
		state.view = { w: 1600, h: 600 };
		expect(clampCamX(state, 1e9)).toBe(state.level.worldW - 1600);
		// A view taller than the world has no scroll room: it centres the band.
		state.view = { w: 1100, h: 900 };
		expect(clampCamY(state, 1e9)).toBe(-150);
		expect(clampCamY(state, -50)).toBe(-150);
		// A shorter view still scrolls within the world.
		state.view = { w: 1100, h: 500 };
		expect(clampCamY(state, 1e9)).toBe(100);
		expect(clampCamY(state, -50)).toBe(0);
	});
});

describe('update bookkeeping', () => {
	it('accumulates play time and burns down invulnerability', () => {
		const { state } = makeWorld(0);
		const fx = stubEffects();
		state.invuln = 100;
		update(state, DT, 0, fx);
		expect(state.timeMs).toBeCloseTo(DT, 5);
		expect(state.invuln).toBeCloseTo(100 - DT, 5);
	});

	it('does nothing outside play mode', () => {
		const { state } = makeWorld(0);
		const fx = stubEffects();
		state.mode = 'won';
		update(state, DT, 0, fx);
		expect(state.timeMs).toBe(0);
	});
});

describe('fallbackIsland', () => {
	it('retreats to the island before the crab, never past island 0', () => {
		const { state } = makeWorld(1); // Indian: crabs on islands 1, 3, 5
		state.checkpoint = 3;
		expect(fallbackIsland(state, 3)).toBe(2);
		expect(fallbackIsland(state, 1)).toBe(0);
		state.checkpoint = 0;
		// Already behind the crab's island — stay put.
		expect(fallbackIsland(state, 3)).toBe(0);
	});

	it('skips volcano islands on the way back', () => {
		const { state } = makeWorld(3); // Pacific: volcanoes on islands 2, 4, 6
		state.checkpoint = 3;
		// A pinch on island 3 would land on volcano island 2 — retreat to 1.
		expect(fallbackIsland(state, 3)).toBe(1);
	});
});

describe('a crab pinch', () => {
	it('sends the hamster back one island so he cannot respawn into the claws', () => {
		const { state, ham } = makeWorld(1);
		const fx = stubEffects();
		state.checkpoint = 1; // standing on the crab island itself
		const crab = /** @type {import('../../public/hamster-islands/src/state.js').Crab} */ (
			state.crabs[0]
		);
		Matter.Body.setPosition(ham, { x: crab.x, y: ISLAND_TOP_Y - 17 });
		Matter.Body.setVelocity(ham, { x: 0, y: 0 });
		runUntil(state, fx, () => state.invuln > 0, 30);
		expect(state.checkpoint).toBe(0);
		expect(ham.position.x).toBeCloseTo(islandPerch(state, 0).x, 5);
	});
});
