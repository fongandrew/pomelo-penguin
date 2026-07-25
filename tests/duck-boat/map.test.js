import { describe, expect, it } from 'vitest';

import { mapTap } from '../../public/duck-boat/src/map.js';
import { blankState } from './helpers.js';

/** @typedef {import('../../public/duck-boat/src/state.js').Dock} Dock */
/** @typedef {import('../../public/duck-boat/src/state.js').Parcel} Parcel */
/** @typedef {import('../../public/duck-boat/src/state.js').State} State */

/**
 * @param {number} id
 * @returns {Dock}
 */
const dock = (id) => /** @type {Dock} */ (/** @type {unknown} */ ({ id }));

/**
 * @param {Dock} from
 * @param {Dock} to
 * @param {string} item
 * @returns {Parcel}
 */
const job = (from, to, item) =>
	/** @type {Parcel} */ (
		/** @type {unknown} */ ({
			item,
			from,
			to,
			sender: { name: 'A' },
			receiver: { name: 'B' },
			color: '#e8632f',
			base: 5,
			tip0: 5,
			age: 0,
			state: 'waiting',
		})
	);

describe('mapTap', () => {
	/**
	 * Three docks: `a` mails two parcels and gets one back, `c` only receives.
	 *
	 * @returns {{ state: State, jobs: Parcel[] }}
	 */
	function scene() {
		const a = dock(0),
			b = dock(1),
			c = dock(2);
		const jobs = [job(a, b, '🦴'), job(a, c, '🧶'), job(b, a, '🥕')];
		const state = blankState();
		state.parcels = jobs;
		state.map.marks = [
			{ x: 20, y: 20, r: 15, dock: a },
			{ x: 90, y: 20, r: 15, dock: b },
			{ x: 160, y: 20, r: 15, dock: c },
		];
		return { state, jobs };
	}

	it('steps through every parcel a critter is mailing, then clears', () => {
		const { state, jobs } = scene();
		mapTap(state, 20, 20);
		expect(state.selectedParcel).toBe(jobs[0]);
		mapTap(state, 20, 20); // same dock again → its second parcel
		expect(state.selectedParcel).toBe(jobs[1]);
		mapTap(state, 20, 20); // and its incoming one
		expect(state.selectedParcel).toBe(jobs[2]);
		mapTap(state, 20, 20);
		expect(state.selectedParcel).toBeNull();
	});

	it('falls back to what a critter is receiving when it sends nothing', () => {
		const { state, jobs } = scene();
		mapTap(state, 160, 20); // dock c only ever receives
		expect(state.selectedParcel).toBe(jobs[1]);
	});

	it('clears the selection on a tap that misses every pin', () => {
		const { state, jobs } = scene();
		state.selectedParcel = /** @type {Parcel} */ (jobs[0]);
		mapTap(state, 300, 300);
		expect(state.selectedParcel).toBeNull();
	});
});
