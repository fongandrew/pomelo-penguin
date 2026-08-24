/**
 * The frame loop. Same shape as every other game in this repo: a pure `dt`
 * helper so the cap is unit-testable without RAF, and a `stop()` for tests.
 */

/**
 * Frame delta in seconds, capped so a backgrounded tab can't fast-forward on
 * resume.
 *
 * @param {number} now
 * @param {number} lastT
 * @returns {number}
 */
export function computeDt(now, lastT) {
	return Math.min(0.05, (now - lastT) / 1000);
}

/**
 * @param {(dt: number, now: number) => void} frame
 * @returns {() => void}
 */
export function startLoop(frame) {
	let lastT = 0;
	let started = false;
	let stopped = false;

	/** @param {number} now */
	function tick(now) {
		if (stopped) return;
		if (!started) {
			lastT = now;
			started = true;
		}
		const dt = computeDt(now, lastT);
		lastT = now;
		frame(dt, now);
		requestAnimationFrame(tick);
	}
	requestAnimationFrame(tick);

	return () => {
		stopped = true;
	};
}
