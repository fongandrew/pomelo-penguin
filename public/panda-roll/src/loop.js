/**
 * The render/update loop. Integrates a variable `dt` every animation frame
 * (capped so a backgrounded tab can't fast-forward the run on resume). Pause
 * is handled inside `update` by phase, so draw keeps running while frozen.
 */

/** @typedef {import('./state.js').State} State */

/**
 * Frame delta in seconds, capped at 0.033 (~30fps floor for the integrator).
 * Pure, so the cap math is unit-testable without RAF.
 *
 * @param {number} now
 * @param {number} lastT
 * @returns {number}
 */
export function computeDt(now, lastT) {
	return Math.min(0.033, (now - lastT) / 1000);
}

/**
 * @typedef {object} LoopHooks
 * @property {State} state
 * @property {(state: State, dt: number) => void} tick
 * @property {(state: State, dt: number, now: number) => void} draw
 */

/**
 * Start the RAF loop. Returns a `stop()` for tests to halt it cleanly. The
 * first frame seeds `lastT` from its own timestamp so its `dt` is ~0.
 *
 * @param {LoopHooks} hooks
 * @returns {() => void}
 */
export function startLoop({ state, tick, draw }) {
	let lastT = 0;
	let started = false;
	let stopped = false;

	/** @param {number} now */
	function frame(now) {
		if (stopped) return;
		if (!started) {
			lastT = now;
			started = true;
		}
		const dt = computeDt(now, lastT);
		lastT = now;
		tick(state, dt);
		draw(state, dt, now);
		requestAnimationFrame(frame);
	}
	requestAnimationFrame(frame);

	return () => {
		stopped = true;
	};
}
