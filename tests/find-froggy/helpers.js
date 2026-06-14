/** @typedef {import('../../public/find-froggy/src/state.js').State} State */

/**
 * A blank world-state for testing the pure world/scene builders. `els` is
 * omitted (the builders never read it), so this skips `createInitialState`,
 * which would call `matchMedia` — unimplemented under jsdom.
 *
 * @returns {State}
 */
export function blankState() {
	return /** @type {State} */ (
		/** @type {unknown} */ ({
			reduce: false,
			worldW: 0,
			worldH: 0,
			scale: 1,
			bodies: [],
			scenePads: [],
			scenePerches: [],
			sceneBigObs: [],
			sceneSmallObs: [],
			targetHex: '#000000',
			creatures: [],
			found: 0,
		})
	);
}
