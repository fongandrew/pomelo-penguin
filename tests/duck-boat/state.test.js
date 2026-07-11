import { describe, expect, it } from 'vitest';

import { parcelsLeft, parcelValue } from '../../public/duck-boat/src/state.js';
import { blankState } from './helpers.js';

/** @typedef {import('../../public/duck-boat/src/state.js').Parcel} Parcel */

/**
 * @param {Partial<Parcel>} over
 * @returns {Parcel}
 */
const parcel = (over) =>
	/** @type {Parcel} */ (
		/** @type {unknown} */ ({ base: 6, tip0: 5, age: 0, state: 'waiting', ...over })
	);

describe('parcelValue', () => {
	it('pays base + full tip when fresh', () => {
		expect(parcelValue(parcel({ age: 0 }))).toBe(11);
	});

	it('decays the tip (never the base) as the parcel waits', () => {
		const fresh = parcelValue(parcel({ age: 0 }));
		const stale = parcelValue(parcel({ age: 80 }));
		const ancient = parcelValue(parcel({ age: 10000 }));
		expect(stale).toBeLessThan(fresh);
		expect(stale).toBeGreaterThanOrEqual(6);
		expect(ancient).toBe(6);
	});
});

describe('parcelsLeft', () => {
	it('counts waiting + carried but not done', () => {
		const state = blankState();
		state.parcels = [
			parcel({ state: 'waiting' }),
			parcel({ state: 'carried' }),
			parcel({ state: 'done' }),
		];
		expect(parcelsLeft(state)).toBe(2);
	});
});
