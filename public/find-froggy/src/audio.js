/**
 * Tiny WebAudio sound effects — a lazily-created shared `AudioContext`, a
 * one-shot `tone` primitive, and the two cues the game plays: `boing` when a
 * baby is tapped and `fanfare` on a win. The context is created/resumed on the
 * first user gesture (browsers block autoplay otherwise).
 */

/**
 * @typedef {object} Audio
 * @property {() => AudioContext | null} ctx   Resume/create the shared context.
 * @property {() => void} boing
 * @property {() => void} fanfare
 */

/**
 * @returns {Audio}
 */
export function createAudio() {
	/** @type {AudioContext | null} */
	let actx = null;

	function ctx() {
		if (!actx) {
			try {
				actx = new (
					window.AudioContext || /** @type {any} */ (window).webkitAudioContext
				)();
			} catch {
				// AudioContext unavailable — game stays playable, just silent.
			}
		}
		if (actx && actx.state === 'suspended') actx.resume();
		return actx;
	}

	/**
	 * @param {number} f      Start frequency.
	 * @param {number} t      Start time (context clock).
	 * @param {number} d      Duration in seconds.
	 * @param {OscillatorType} [type]
	 * @param {number} [v]    Peak gain.
	 * @param {number} [slide] Optional glide-to frequency.
	 */
	function tone(f, t, d, type, v, slide) {
		const c = ctx();
		if (!c) return;
		const o = c.createOscillator(),
			g = c.createGain();
		o.type = type || 'triangle';
		o.frequency.setValueAtTime(f, t);
		if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
		g.gain.setValueAtTime(0.0001, t);
		g.gain.exponentialRampToValueAtTime(v || 0.25, t + 0.012);
		g.gain.exponentialRampToValueAtTime(0.0001, t + d);
		o.connect(g).connect(c.destination);
		o.start(t);
		o.stop(t + d + 0.02);
	}

	function boing() {
		const c = ctx();
		if (c) tone(360, c.currentTime, 0.22, 'triangle', 0.3, 760);
	}

	function fanfare() {
		const c = ctx();
		if (!c) return;
		const t = c.currentTime;
		[523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.12, 0.22, 'triangle', 0.26));
	}

	return { ctx, boing, fanfare };
}
