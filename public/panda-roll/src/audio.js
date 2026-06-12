/**
 * WebAudio sfx — synthesized, no assets. Pickup pitch climbs with the combo
 * (spec §9), landings get a low "pomf", slams a bigger one. The context is
 * created lazily and resumed on the first user gesture (`unlock`), which the
 * mobile-web rules require (spec §8).
 */

/** @typedef {import('./state.js').GameEvent} GameEvent */

const MUTE_KEY = 'panda-roll:muted';

/**
 * @typedef {object} Audio
 * @property {() => void} unlock
 * @property {(events: GameEvent[]) => void} consume
 * @property {(muted: boolean) => void} setMuted
 * @property {() => boolean} getMuted
 */

/** @returns {Audio} */
export function createAudio() {
	/** @type {AudioContext | null} */
	let ctx = null;
	/** @type {GainNode | null} */
	let master = null;
	let muted = false;
	try {
		muted = localStorage.getItem(MUTE_KEY) === '1';
	} catch {
		// Storage unavailable (private mode) — default to sound on.
	}

	function ensure() {
		if (ctx) return;
		const Ctor = window.AudioContext ?? /** @type {any} */ (window).webkitAudioContext;
		if (!Ctor) return;
		ctx = new Ctor();
		master = ctx.createGain();
		master.gain.value = muted ? 0 : 0.5;
		master.connect(ctx.destination);
	}

	/**
	 * One enveloped oscillator note.
	 *
	 * @param {number} freq
	 * @param {number} dur
	 * @param {OscillatorType} type
	 * @param {number} gain
	 * @param {number} [glideTo]  Optional pitch sweep target.
	 */
	function note(freq, dur, type, gain, glideTo) {
		if (!ctx || !master || muted) return;
		const t = ctx.currentTime;
		const osc = ctx.createOscillator();
		const env = ctx.createGain();
		osc.type = type;
		osc.frequency.setValueAtTime(freq, t);
		if (glideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
		env.gain.setValueAtTime(gain, t);
		env.gain.exponentialRampToValueAtTime(0.001, t + dur);
		osc.connect(env);
		env.connect(master);
		osc.start(t);
		osc.stop(t + dur);
	}

	/** @param {GameEvent} ev */
	function play(ev) {
		switch (ev.type) {
			case 'pickup': {
				// Ascending pitch as the combo climbs.
				const step = Math.min(12, ev.chain - 1);
				const base = ev.tier === 'envelope' ? 740 : ev.tier === 'coin' ? 660 : 520;
				note(base * Math.pow(2, step / 12), 0.12, 'triangle', 0.3);
				if (ev.tier === 'coin' || ev.tier === 'envelope') {
					note(base * Math.pow(2, (step + 7) / 12), 0.18, 'triangle', 0.22);
				}
				break;
			}
			case 'jump':
				note(220, 0.18, 'sine', 0.25, 440 + ev.charge * 320);
				break;
			case 'land':
				if (ev.slam) {
					note(90, 0.22, 'sine', 0.45, 45);
					note(180, 0.1, 'triangle', 0.2);
				} else if (ev.impact > 3) {
					note(110, 0.12, 'sine', 0.25, 70);
				}
				break;
			case 'bounce':
				note(180, 0.3, 'sine', 0.35, 520);
				break;
			case 'hit':
				note(140, 0.15, 'square', 0.18, 80);
				break;
			case 'tuck':
				note(ev.tucked ? 300 : 420, 0.08, 'sine', 0.15, ev.tucked ? 200 : 560);
				break;
			case 'finish': {
				const now = [523, 659, 784, 1047];
				now.forEach((f, i) => {
					setTimeout(() => note(f, 0.25, 'triangle', 0.3), i * 110);
				});
				break;
			}
		}
	}

	return {
		unlock() {
			ensure();
			if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
		},
		consume(events) {
			if (muted || !ctx) return;
			for (const ev of events) play(ev);
		},
		setMuted(m) {
			muted = m;
			if (master) master.gain.value = m ? 0 : 0.5;
			try {
				localStorage.setItem(MUTE_KEY, m ? '1' : '0');
			} catch {
				// Best-effort persistence only.
			}
		},
		getMuted: () => muted,
	};
}
