import { describe, expect, it } from 'vitest';

import { renderHUD } from '../../public/duck-boat/src/ui.js';
import { blankState } from './helpers.js';

/** @typedef {import('../../public/duck-boat/src/state.js').Parcel} Parcel */

/**
 * @param {string} item
 * @param {Parcel['state']} state
 * @returns {Parcel}
 */
const parcel = (item, state) =>
	/** @type {Parcel} */ (/** @type {unknown} */ ({ item, base: 5, tip0: 5, age: 0, state }));

describe('renderHUD', () => {
	it('shows money, parcels left, and the carried item icons', () => {
		const state = blankState();
		state.money = 42;
		state.parcels = [
			parcel('🦴', 'carried'),
			parcel('🧶', 'carried'),
			parcel('🥕', 'waiting'),
			parcel('🍯', 'done'),
		];
		renderHUD(state);
		expect(state.els.moneyval.textContent).toBe('42');
		expect(state.els.pkgval.textContent).toBe('3');
		expect(state.els.carriedval.textContent).toBe('🦴🧶');
		expect(state.els.carriedsep.style.display).toBe('');
	});

	it('hides the carried section when the boat is empty', () => {
		const state = blankState();
		state.parcels = [parcel('🥕', 'waiting')];
		renderHUD(state);
		expect(state.els.carriedval.textContent).toBe('');
		expect(state.els.carriedsep.style.display).toBe('none');
	});

	it('does nothing while the dirty flag is clear', () => {
		const state = blankState();
		renderHUD(state);
		state.money = 99;
		renderHUD(state); // hudDirty already consumed
		expect(state.els.moneyval.textContent).toBe('0');
	});
});
