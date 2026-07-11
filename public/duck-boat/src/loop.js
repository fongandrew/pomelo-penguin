/**
 * The render/update loop. Integrates a variable `dt` every animation frame
 * (capped so a backgrounded tab can't fast-forward the shift on resume).
 * Pause gating lives in the caller's `tick` hook — the draw hook always runs
 * so the planning map stays animated while the simulation is frozen.
 */

/** @typedef {import('./state.js').State} State */

/**
 * Frame delta in seconds, capped at 0.05. Pure, so the cap math is
 * unit-testable without RAF.
 *
 * @param {number} now
 * @param {number} lastT
 * @returns {number}
 */
export function computeDt(now, lastT) {
	return Math.min(0.05, (now - lastT) / 1000);
}

/**
 * @typedef {object} LoopHooks
 * @property {State} state
 * @property {(state: State, dt: number, now: number) => void} tick
 * @property {(state: State, now: number) => void} draw
 */

/**
 * Start the RAF loop. Returns a `stop()` for tests to halt it cleanly. The
 * first frame seeds `lastT` from its own timestamp so its `dt` is ~0,
 * avoiding a large first-frame step.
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
		tick(state, dt, now);
		draw(state, now);
		requestAnimationFrame(frame);
	}
	requestAnimationFrame(frame);

	return () => {
		stopped = true;
	};
}
