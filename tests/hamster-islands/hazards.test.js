import Matter from 'matter-js';
import { describe, expect, it } from 'vitest';

import {
	CRAB_COOL_MS,
	CRAB_KNOCK_VX,
	CRAB_KNOCK_VY,
	ISLAND_TOP_Y,
	VOLCANO_ERUPT_AT,
	VOLCANO_WARN_AT,
	WATER_Y,
} from '../../public/hamster-islands/src/constants.js';
import {
	updateCrabs,
	updateFish,
	updateSharks,
	updateVolcanoes,
	volcanoPhase,
	windPhase,
} from '../../public/hamster-islands/src/hazards.js';
import { makeWorld } from './helpers.js';

describe('windPhase', () => {
	// calm for period - warn - gust ms, then warn, then gust, then calm again.
	const wind = { period: 8000, warn: 1300, gust: 1700 };

	it('is calm until the warning window opens', () => {
		expect(windPhase(wind, 0)).toBe('calm');
		expect(windPhase(wind, 4999)).toBe('calm');
	});

	it('warns for `warn` ms before the gust', () => {
		expect(windPhase(wind, 5000)).toBe('warn');
		expect(windPhase(wind, 6299)).toBe('warn');
	});

	it('gusts for the last `gust` ms of the cycle', () => {
		expect(windPhase(wind, 6300)).toBe('gust');
		expect(windPhase(wind, 7999)).toBe('gust');
	});

	it('wraps back to calm on the next cycle', () => {
		expect(windPhase(wind, 8000)).toBe('calm');
		expect(windPhase(wind, 8000 + 5000)).toBe('warn');
	});
});

describe('volcanoPhase', () => {
	it('is calm before the warn threshold', () => {
		expect(volcanoPhase(0)).toBe('calm');
		expect(volcanoPhase(VOLCANO_WARN_AT - 0.001)).toBe('calm');
	});

	it('smokes between warn and erupt thresholds', () => {
		expect(volcanoPhase(VOLCANO_WARN_AT)).toBe('warn');
		expect(volcanoPhase(VOLCANO_ERUPT_AT - 0.001)).toBe('warn');
	});

	it('erupts from the erupt threshold to the end of the cycle', () => {
		expect(volcanoPhase(VOLCANO_ERUPT_AT)).toBe('erupt');
		expect(volcanoPhase(0.999)).toBe('erupt');
	});
});

describe('updateFish', () => {
	// Atlantic's first fish spout (phase 0), wherever the level data puts it.
	/** @param {import('../../public/hamster-islands/src/state.js').State} state */
	const fishX = (state) =>
		/** @type {import('../../public/hamster-islands/src/state.js').Fish} */ (state.fish[0]).x;

	it('returns a lose event when the hamster overlaps a fish mid-leap', () => {
		const { state, ham } = makeWorld(0);
		state.timeMs = 550; // p = 0.25 — fish on the way up
		const p = 0.25;
		const fishY = WATER_Y - Math.sin((p / 0.55) * Math.PI) * 150;
		Matter.Body.setPosition(ham, { x: fishX(state), y: fishY });
		const ev = updateFish(state);
		expect(ev).not.toBeNull();
		expect(ev?.type).toBe('lose');
	});

	it('cannot hit a blinking (invulnerable) hamster', () => {
		const { state, ham } = makeWorld(0);
		state.timeMs = 550;
		state.invuln = 500;
		Matter.Body.setPosition(ham, {
			x: fishX(state),
			y: WATER_Y - Math.sin((0.25 / 0.55) * Math.PI) * 150,
		});
		expect(updateFish(state)).toBeNull();
	});

	it('is harmless while the fish is underwater', () => {
		const { state, ham } = makeWorld(0);
		state.timeMs = 1400; // p ≈ 0.64 — past the up window
		Matter.Body.setPosition(ham, { x: fishX(state), y: WATER_Y + 12 });
		expect(updateFish(state)).toBeNull();
	});
});

describe('updateSharks', () => {
	it('patrols between x0 and x1, turning at each end', () => {
		const { state } = makeWorld(0); // shark patrols 820..1050, starts mid at 935
		const shark = /** @type {import('../../public/hamster-islands/src/state.js').Shark} */ (
			state.sharks[0]
		);
		expect(shark.x).toBe((shark.x0 + shark.x1) / 2);
		let turnedEast = false;
		let turnedWest = false;
		for (let i = 0; i < 200; i++) {
			// Hamster stays parked on the start island, far from the patrol.
			expect(updateSharks(state, 100)).toBeNull();
			expect(shark.x).toBeGreaterThanOrEqual(shark.x0);
			expect(shark.x).toBeLessThanOrEqual(shark.x1);
			if (shark.dir === -1) turnedWest = true;
			if (turnedWest && shark.dir === 1) turnedEast = true;
		}
		expect(turnedWest).toBe(true);
		expect(turnedEast).toBe(true);
		expect(shark.state).toBe('swim');
	});
});

describe('updateCrabs', () => {
	it('pinches a nearby hamster: knockback, pinch event with the island, and a cooldown', () => {
		const { state, ham } = makeWorld(1); // Indian: crabs on islands 1, 3, 5
		const crab = /** @type {import('../../public/hamster-islands/src/state.js').Crab} */ (
			state.crabs[0]
		);
		Matter.Body.setPosition(ham, { x: crab.x + 5, y: ISLAND_TOP_Y });
		Matter.Body.setVelocity(ham, { x: 0, y: 0 });
		const ev = updateCrabs(state, 16);
		expect(ev?.type).toBe('pinch');
		expect(ev?.island).toBe(crab.island);
		expect(ham.velocity.x).toBeCloseTo(CRAB_KNOCK_VX, 5);
		expect(ham.velocity.y).toBeCloseTo(-CRAB_KNOCK_VY, 5);
		expect(crab.cool).toBe(CRAB_COOL_MS);
	});

	it('cannot re-pinch during the cooldown', () => {
		const { state, ham } = makeWorld(1);
		const crab = /** @type {import('../../public/hamster-islands/src/state.js').Crab} */ (
			state.crabs[0]
		);
		Matter.Body.setPosition(ham, { x: crab.x + 5, y: ISLAND_TOP_Y });
		expect(updateCrabs(state, 16)?.type).toBe('pinch');
		Matter.Body.setPosition(ham, { x: crab.x + 5, y: ISLAND_TOP_Y });
		Matter.Body.setVelocity(ham, { x: 0, y: 0 });
		expect(updateCrabs(state, 16)).toBeNull();
		expect(ham.velocity.x).toBe(0);
		expect(ham.velocity.y).toBe(0);
	});
});

describe('updateVolcanoes', () => {
	it('loses the hamster standing on an erupting island', () => {
		const { state, ham } = makeWorld(3); // Pacific: volcano on island 2, period 8000, phase 0
		state.timeMs = 6400; // p = 0.8 → erupting
		const isle =
			/** @type {import('../../public/hamster-islands/src/levels.js').IslandSpec} */ (
				state.level.islands[2]
			);
		Matter.Body.setPosition(ham, { x: isle.x, y: ISLAND_TOP_Y - 10 });
		const ev = updateVolcanoes(state);
		expect(state.volcanoes[0]?.state).toBe('erupt');
		expect(ev?.type).toBe('lose');
	});

	it('still advances the cycle but spares an invulnerable hamster', () => {
		const { state, ham } = makeWorld(3);
		state.timeMs = 6400;
		state.invuln = 1000;
		const isle =
			/** @type {import('../../public/hamster-islands/src/levels.js').IslandSpec} */ (
				state.level.islands[2]
			);
		Matter.Body.setPosition(ham, { x: isle.x, y: ISLAND_TOP_Y - 10 });
		expect(updateVolcanoes(state)).toBeNull();
		expect(state.volcanoes[0]?.state).toBe('erupt');
	});
});
