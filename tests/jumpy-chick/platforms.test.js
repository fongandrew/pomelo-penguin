import { describe, expect, it } from 'vitest';

import {
	cullPlatforms,
	makePlatform,
	maybeAddEnemy,
} from '../../public/jumpy-chick/src/platforms.js';
import { makeState } from './helpers.js';

describe('makePlatform', () => {
	it('produces a short island when the roll is below shortChance', () => {
		const state = makeState({ rng: () => 0 });
		const p = makePlatform(state, 100, 0);
		expect(p.w).toBeGreaterThanOrEqual(70);
		expect(p.w).toBeLessThanOrEqual(110);
		expect(p.x).toBe(100);
		expect(p.index).toBe(0);
		expect(p.scored).toBe(false);
		expect(p.enemy).toBeNull();
	});

	it('produces a wide island when the roll is above shortChance', () => {
		const state = makeState({ rng: () => 0.99 });
		const p = makePlatform(state, 0, 0);
		expect(p.w).toBeGreaterThanOrEqual(140);
		expect(p.w).toBeLessThanOrEqual(210);
	});

	it('keeps the island top within the clearable band', () => {
		const state = makeState({ rng: () => 0.5 });
		const p = makePlatform(state, 0, 100);
		expect(p.top).toBeGreaterThanOrEqual(state.view.h * 0.32);
		expect(p.top).toBeLessThanOrEqual(state.view.h * 0.74);
	});
});

describe('maybeAddEnemy', () => {
	/** @param {number} index */
	function platformAt(index) {
		return { x: 0, top: 300, w: 120, scored: false, index, enemy: null };
	}

	it('never spawns on the first 10 islands', () => {
		const state = makeState({ rng: () => 0 });
		for (let idx = 1; idx <= 10; idx++) {
			expect(maybeAddEnemy(state, platformAt(idx), [])).toBeNull();
		}
	});

	it('spawns only cats in the 11–20 tier', () => {
		const state = makeState({ rng: () => 0 });
		const enemy = maybeAddEnemy(state, platformAt(15), []);
		expect(enemy).not.toBeNull();
		expect(enemy?.type).toBe('cat');
	});

	it('can spawn crabs once past island 20', () => {
		// rng 0.5: passes the spawn roll (0.5 ≤ p=0.55) and picks index 1 (crab).
		const state = makeState({ rng: () => 0.5 });
		const enemy = maybeAddEnemy(state, platformAt(25), []);
		expect(enemy?.type).toBe('crab');
	});

	it('enforces the per-window spacing cap', () => {
		const state = makeState({ rng: () => 0 });
		// Tier 11–20: window 2, max 1. One enemy in the previous island already
		// meets the cap, so this island must stay safe even with a spawning roll.
		expect(maybeAddEnemy(state, platformAt(15), [true])).toBeNull();
	});
});

describe('cullPlatforms', () => {
	it('drops far-behind islands but keeps the last safe island', () => {
		const state = makeState();
		const safe = { x: 50, top: 300, w: 120, scored: true, index: 1, enemy: null };
		const behind = { x: -5000, top: 300, w: 120, scored: true, index: 0, enemy: null };
		const ahead = { x: 4000, top: 300, w: 120, scored: false, index: 2, enemy: null };
		state.platforms = [behind, safe, ahead];
		state.chick.lastSafePlatform = safe;
		state.cameraX = 3000;

		cullPlatforms(state);

		expect(state.platforms).toContain(safe);
		expect(state.platforms).toContain(ahead);
		expect(state.platforms).not.toContain(behind);
	});
});
