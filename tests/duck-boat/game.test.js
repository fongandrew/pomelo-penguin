import { afterEach, describe, expect, it, vi } from 'vitest';

import { ANIMALS } from '../../public/duck-boat/src/constants.js';
import { newShift, update } from '../../public/duck-boat/src/game.js';
import { blankState, silentAudio } from './helpers.js';

/** @typedef {import('../../public/duck-boat/src/state.js').World} World */
/** @typedef {import('../../public/duck-boat/src/state.js').Dock} Dock */
/** @typedef {import('../../public/duck-boat/src/state.js').Parcel} Parcel */

/**
 * A hand-built 2-node world: one straight calm canal along the x axis with a
 * dock near each end. Deterministic — no procedural generation.
 *
 * @param {number} [flowSpeed]
 * @returns {World}
 */
function tinyWorld(flowSpeed = 0) {
	const a = { x: 0, y: 0, c: 0, r: 0, id: 0 };
	const b = { x: 300, y: 0, c: 1, r: 0, id: 1 };
	const e = { a, b, len: 300, flowDir: flowSpeed ? 1 : 0, flowSpeed, id: 0 };
	/**
	 * @param {number} x
	 * @param {number} id
	 * @returns {Dock}
	 */
	const dock = (x, id) => ({
		edge: e,
		padX: x,
		padY: 36,
		x,
		y: 9,
		hx: x,
		hy: 60,
		ang: 0,
		side: 1,
		animal: /** @type {import('../../public/duck-boat/src/constants.js').Animal} */ (
			ANIMALS[id]
		),
		id,
	});
	return {
		cols: 2,
		rows: 1,
		nodes: [a, b],
		edges: [e],
		adjN: new Map([
			[0, [[1, 300]]],
			[1, [[0, 300]]],
		]),
		docks: [dock(50, 0), dock(250, 1)],
		scenery: [],
		start: a,
		reach: new Set([0, 1]),
	};
}

/**
 * @param {World} world
 * @param {Partial<Parcel>} [over]
 * @returns {Parcel}
 */
function job(world, over) {
	const from = /** @type {Dock} */ (world.docks[0]);
	const to = /** @type {Dock} */ (world.docks[1]);
	return {
		item: '🦴',
		from,
		to,
		sender: from.animal,
		receiver: to.animal,
		color: '#e8632f',
		base: 5,
		tip0: 5,
		age: 0,
		state: 'waiting',
		...over,
	};
}

afterEach(() => {
	vi.useRealTimers();
});

describe('pickups and deliveries', () => {
	it('picks up a waiting parcel when the duck reaches its dock', () => {
		const state = blankState();
		state.world = tinyWorld();
		state.parcels = [job(state.world)];
		state.duck.x = 50;
		state.duck.y = 9;
		update(state, 0.016, 1000, silentAudio());
		expect(state.parcels[0]?.state).toBe('carried');
		expect(state.floaters.length).toBe(1);
		expect(state.hudDirty).toBe(true);
	});

	it('has no carry limit — the hold takes every parcel at the dock', () => {
		const state = blankState();
		state.world = tinyWorld();
		state.parcels = [job(state.world), job(state.world), job(state.world), job(state.world)];
		state.duck.x = 50;
		state.duck.y = 9;
		// one pickup per step (the loop breaks after each), so four steps for four parcels
		for (let i = 0; i < 4; i++) update(state, 0.016, 1000 + i, silentAudio());
		expect(state.parcels.filter((p) => p.state === 'carried').length).toBe(4);
		expect(state.parcels.filter((p) => p.state === 'waiting').length).toBe(0);
	});

	it('pays base + tip on delivery and combos quick follow-ups', () => {
		const state = blankState();
		state.world = tinyWorld();
		state.parcels = [
			job(state.world, { state: 'carried' }),
			job(state.world, { state: 'carried' }),
		];
		state.duck.x = 250;
		state.duck.y = 9;
		update(state, 0, 1000, silentAudio());
		expect(state.parcels.filter((p) => p.state === 'done').length).toBe(1);
		expect(state.money).toBe(10); // base 5 + tip 5, no combo on the first drop
		expect(state.combo).toBe(0);

		// second delivery lands within the 12s combo window → +2 combo bonus
		update(state, 0, 2000, silentAudio());
		expect(state.parcels.filter((p) => p.state === 'done').length).toBe(2);
		expect(state.combo).toBe(1);
		expect(state.money).toBe(10 + 12);
		expect(state.stats.bestCombo).toBe(1);
	});

	it('finishes the shift (paused + summary) after the last delivery', () => {
		vi.useFakeTimers();
		const state = blankState();
		state.world = tinyWorld();
		state.parcels = [job(state.world, { state: 'carried' })];
		state.duck.x = 250;
		state.duck.y = 9;
		update(state, 0, 1000, silentAudio());
		expect(state.paused).toBe(false);
		vi.advanceTimersByTime(700);
		expect(state.paused).toBe(true);
	});
});

describe('duck movement', () => {
	it('paddling accelerates toward the drag direction', () => {
		const state = blankState();
		state.world = tinyWorld();
		state.duck.x = 150;
		state.duck.y = 0;
		state.duck.paddling = true;
		state.duck.anchorX = 100;
		state.duck.anchorY = 100;
		state.duck.tx = 160; // pure screen-right drag → world +x, -y
		state.duck.ty = 100;
		update(state, 0.016, 1000, silentAudio());
		expect(state.duck.vx).toBeGreaterThan(0);
		expect(state.duck.vy).toBeLessThan(0);
	});

	it('a current pushes the drifting duck along the flow', () => {
		const state = blankState();
		state.world = tinyWorld(92);
		state.duck.x = 150; // mid-edge: no junction slack, full push
		state.duck.y = 0;
		update(state, 0.016, 1000, silentAudio());
		expect(state.duck.vx).toBeGreaterThan(0);
		expect(state.duck.x).toBeGreaterThan(150);
	});

	it('keeps the duck inside the canal', () => {
		const state = blankState();
		state.world = tinyWorld();
		state.duck.x = 150;
		state.duck.y = 40; // outside the CANAL_HW - 9 limit
		update(state, 0.016, 1000, silentAudio());
		expect(Math.abs(state.duck.y)).toBeLessThanOrEqual(17);
	});
});

describe('newShift', () => {
	it('rolls a world, jobs, and opens the planning map', () => {
		const state = blankState();
		newShift(state);
		expect(state.world).not.toBeNull();
		expect(state.parcels.length).toBeGreaterThan(0);
		for (const p of state.parcels) {
			expect(p.state).toBe('waiting');
			expect(p.base).toBeGreaterThanOrEqual(4);
			expect(p.from).not.toBe(p.to);
		}
		expect(state.duck.x).toBe(state.world?.start.x);
		expect(state.paused).toBe(true); // planning map is open
		expect(state.els.maptitle.textContent).toContain('Shift 1');
	});

	it('leaves some critters receive-only instead of everyone doing both', () => {
		for (const size of /** @type {const} */ (['small', 'medium', 'large'])) {
			const state = blankState();
			state.mapSize = size;
			newShift(state);
			const docks = /** @type {World} */ (state.world).docks;
			const senders = new Set(state.parcels.map((p) => p.from));
			const receivers = new Set(state.parcels.map((p) => p.to));
			// somebody only ever receives, and not every dock is mailing
			expect(docks.some((d) => receivers.has(d) && !senders.has(d))).toBe(true);
			expect(senders.size).toBeLessThan(docks.length);
			// every parcel still starts somewhere real and goes somewhere else
			for (const p of state.parcels) {
				expect(docks).toContain(p.from);
				expect(docks).toContain(p.to);
				expect(p.from).not.toBe(p.to);
			}
		}
	});

	it('keeps running stats on a same-shift re-roll and resets them otherwise', () => {
		const state = blankState();
		state.stats.earned = 42;
		newShift(state, true);
		expect(state.stats.earned).toBe(42);
		newShift(state);
		expect(state.stats.earned).toBe(0);
	});
});
