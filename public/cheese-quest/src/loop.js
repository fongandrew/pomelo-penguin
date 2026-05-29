/**
 * Loop module — owns the dual-clock loop. RAF runs every frame and calls draw;
 * a tick-interval check inside the RAF callback advances simulation. Pausing
 * skips simulation but keeps draw running.
 */

/**
 * Pure helper: should we fire a tick this frame?
 * Exposed so tests can verify the cadence math without RAF.
 *
 * @param {number} now
 * @param {number} lastTick
 * @param {number} tickMs
 * @returns {boolean}
 */
export function shouldTick(now, lastTick, tickMs) {
	return now - lastTick >= tickMs;
}

/**
 * @typedef {object} LoopHooks
 * @property {import('./world.js').State} state
 * @property {(state: import('./world.js').State, now: number) => void} tick
 * @property {(state: import('./world.js').State, now: number) => void} draw
 */

/**
 * Start the RAF loop. Returns a `stop()` for tests to halt the loop cleanly.
 *
 * @param {LoopHooks} hooks
 * @returns {() => void}
 */
export function startLoop({ state, tick, draw }) {
	let lastTick = 0;
	let stopped = false;

	/** @param {number} now */
	function frame(now) {
		if (stopped) return;
		if (!state.paused && shouldTick(now, lastTick, state.tickMs)) {
			tick(state, now);
			lastTick = now;
		}
		draw(state, now);
		requestAnimationFrame(frame);
	}
	requestAnimationFrame(frame);

	return () => {
		stopped = true;
	};
}

/**
 * Default tick: advances `tickCount`. Phase 3+ extends with movement, enemies,
 * combat, etc. — those phases either replace this or compose on top.
 *
 * @param {import('./world.js').State} state
 * @param {number} _now
 */
export function defaultTick(state, _now) {
	state.tickCount += 1;
}
