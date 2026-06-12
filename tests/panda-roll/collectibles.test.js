import { describe, expect, it } from 'vitest';

import { collect, collectibleWorldPos } from '../../public/panda-roll/src/collectibles.js';
import { SCORE } from '../../public/panda-roll/src/constants.js';
import { makeFlatCourse, makePlayingState } from './helpers.js';

describe('collect', () => {
	it('picks up on contact and emits a pickup event', () => {
		const course = makeFlatCourse({
			collectibles: [{ tier: 'fruit', x: 0, z: 7 }],
		});
		const state = makePlayingState(course);
		collect(state);
		expect(state.collected[0]).toBe(true);
		expect(state.collectBase).toBe(SCORE.values.fruit);
		const ev = state.events.find((e) => e.type === 'pickup');
		expect(ev).toBeDefined();
		expect(ev && ev.type === 'pickup' && ev.tier).toBe('fruit');
	});

	it('ignores collectibles out of range and never double-collects', () => {
		const course = makeFlatCourse({
			collectibles: [{ tier: 'fruit', x: 0, z: 30 }],
		});
		const state = makePlayingState(course);
		collect(state);
		expect(state.collected[0]).toBe(false);
		state.panda.z = 30;
		collect(state);
		expect(state.collected[0]).toBe(true);
		collect(state);
		expect(state.collectBase).toBe(SCORE.values.fruit); // banked once
	});

	it('floating pickups need height — rolling under one misses it', () => {
		const course = makeFlatCourse({
			collectibles: [{ tier: 'coin', x: 0, z: 7, y: 5 }],
		});
		const grounded = makePlayingState(course);
		collect(grounded);
		expect(grounded.collected[0]).toBe(false);

		const airborne = makePlayingState(course);
		airborne.panda.grounded = false;
		airborne.panda.y = collectibleWorldPos(course, { tier: 'coin', x: 0, z: 7, y: 5 }).y;
		collect(airborne);
		expect(airborne.collected[0]).toBe(true);
	});

	it('chained pickups carry an ascending chain count in their events', () => {
		const course = makeFlatCourse({
			collectibles: [
				{ tier: 'fruit', x: 0, z: 7 },
				{ tier: 'fruit', x: 0.5, z: 7.5 },
			],
		});
		const state = makePlayingState(course);
		collect(state);
		const chains = state.events.flatMap((e) => (e.type === 'pickup' ? [e.chain] : []));
		expect(chains).toEqual([1, 2]);
	});
});
