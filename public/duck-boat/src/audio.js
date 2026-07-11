/**
 * Tiny oscillator jingles for pickups/deliveries. The AudioContext is created
 * lazily by `unlock()` on the first user gesture (browsers block autoplay);
 * every sfx is a silent no-op until then.
 */

/**
 * @typedef {object} Audio
 * @property {() => void} unlock
 * @property {() => void} pickup
 * @property {() => void} deliver
 * @property {() => void} done
 */

/** @returns {Audio} */
export function createAudio() {
	/** @type {AudioContext | null} */
	let ac = null;

	/**
	 * @param {number} freq
	 * @param {number} [dur]
	 * @param {number} [when]
	 * @param {number} [vol]
	 * @param {OscillatorType} [type]
	 */
	function beep(freq, dur = 0.08, when = 0, vol = 0.12, type = 'triangle') {
		if (!ac) return;
		const o = ac.createOscillator(),
			g = ac.createGain();
		o.type = type;
		o.frequency.value = freq;
		const t0 = ac.currentTime + when;
		g.gain.setValueAtTime(vol, t0);
		g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
		o.connect(g).connect(ac.destination);
		o.start(t0);
		o.stop(t0 + dur + 0.02);
	}

	return {
		unlock() {
			if (!ac) {
				try {
					ac = new AudioContext();
				} catch {
					ac = null;
				}
			}
		},
		pickup() {
			beep(520, 0.07);
			beep(780, 0.09, 0.07);
		},
		deliver() {
			beep(660, 0.07);
			beep(880, 0.07, 0.07);
			beep(1180, 0.12, 0.14, 0.14);
		},
		done() {
			[523, 659, 784, 1047].forEach((f, i) => beep(f, 0.14, i * 0.11, 0.13));
		},
	};
}
