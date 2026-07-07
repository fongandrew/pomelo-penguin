/**
 * Tiny synthesized sound effects through one shared Web Audio context — no
 * asset files. Null-guarded so it degrades to a silent no-op where Web Audio
 * is unavailable (jsdom under vitest). `unlock()` must be called from a user
 * gesture to satisfy mobile autoplay policies.
 */

/** @typedef {'jump' | 'splash' | 'checkpoint' | 'ouch' | 'win'} SoundName */

/**
 * @typedef {object} Audio
 * @property {() => void} unlock Create/resume the context (call on a gesture).
 * @property {(name: SoundName) => void} play
 */

/**
 * @returns {Audio}
 */
export function createAudio() {
	const win = /** @type {any} */ (window);
	/** @type {typeof AudioContext | undefined} */
	const Ctor = win.AudioContext || win.webkitAudioContext;
	if (!Ctor) return { unlock() {}, play() {} };
	const AudioCtor = Ctor;

	/** @type {AudioContext | null} */
	let ctx = null;

	function unlock() {
		if (!ctx) ctx = new AudioCtor();
		if (ctx.state === 'suspended') ctx.resume().catch(() => {});
	}

	/**
	 * One enveloped oscillator blip.
	 *
	 * @param {AudioContext} actx
	 * @param {OscillatorType} type
	 * @param {number} f0 Start frequency.
	 * @param {number} f1 End frequency.
	 * @param {number} dur Seconds.
	 * @param {number} gain
	 * @param {number} [delay]
	 */
	function blip(actx, type, f0, f1, dur, gain, delay = 0) {
		const t0 = actx.currentTime + delay;
		const osc = actx.createOscillator();
		const g = actx.createGain();
		osc.type = type;
		osc.frequency.setValueAtTime(f0, t0);
		osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
		g.gain.setValueAtTime(gain, t0);
		g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
		osc.connect(g).connect(actx.destination);
		osc.start(t0);
		osc.stop(t0 + dur + 0.02);
	}

	/** @param {SoundName} name */
	function play(name) {
		if (!ctx || ctx.state !== 'running') return;
		const a = ctx;
		switch (name) {
			case 'jump':
				blip(a, 'square', 300, 640, 0.14, 0.06);
				break;
			case 'splash':
				blip(a, 'triangle', 500, 90, 0.3, 0.1);
				blip(a, 'sawtooth', 220, 60, 0.25, 0.04, 0.03);
				break;
			case 'checkpoint':
				blip(a, 'sine', 660, 660, 0.09, 0.09);
				blip(a, 'sine', 880, 880, 0.14, 0.09, 0.09);
				break;
			case 'ouch':
				blip(a, 'square', 220, 130, 0.16, 0.08);
				break;
			case 'win':
				blip(a, 'sine', 523, 523, 0.12, 0.1);
				blip(a, 'sine', 659, 659, 0.12, 0.1, 0.12);
				blip(a, 'sine', 784, 784, 0.12, 0.1, 0.24);
				blip(a, 'sine', 1047, 1047, 0.3, 0.1, 0.36);
				break;
		}
	}

	return { unlock, play };
}
