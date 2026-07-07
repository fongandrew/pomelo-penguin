/**
 * The render/update loop. `dt` is the real frame delta in milliseconds,
 * capped so a backgrounded tab can't fast-forward the hazard clocks on
 * resume (the Matter step itself is fixed inside update). `state.paused`
 * skips the simulation tick while keeping draw running, so e2e tests can
 * freeze the world and drive deterministic ticks by hand.
 */

/** @typedef {import('./state.js').State} State */

/**
 * Frame delta in ms, capped at 40 (matching the POC's integrator cap).
 *
 * @param {number} now
 * @param {number} lastT
 * @returns {number}
 */
export function computeDt(now, lastT) {
	return Math.min(40, now - lastT);
}

/**
 * @typedef {object} LoopHooks
 * @property {State} state
 * @property {(state: State, dt: number, now: number) => void} tick
 * @property {(state: State, now: number) => void} draw
 */

/**
 * Start the RAF loop. Returns a `stop()` for tests to halt it cleanly.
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
		if (!state.paused) tick(state, dt, now);
		draw(state, now);
		requestAnimationFrame(frame);
	}
	requestAnimationFrame(frame);

	return () => {
		stopped = true;
	};
}
