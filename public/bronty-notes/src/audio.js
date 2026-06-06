/**
 * Web Audio sound, fully synthesized (spec §10): a piano-ish tone with a fast
 * attack, exponential decay, and a small harmonic stack, plus a sparkle for a
 * perfect snap. Zero assets. The whole module is null-guarded so it degrades to
 * a no-op where `AudioContext` is unavailable (jsdom under vitest), letting the
 * rest of the game be exercised without audio. `ensure()` must be called from a
 * user gesture to satisfy autoplay policies.
 */

import { midiToFreq } from './pitch.js';

/**
 * @typedef {object} Audio
 * @property {() => void} ensure Lazily create/resume the AudioContext (call on a gesture).
 * @property {(midi: number) => void} playNote
 * @property {() => void} sparkle
 * @property {(muted: boolean) => void} setMuted
 * @property {() => boolean} isMuted
 * @property {(volume: number) => void} setVolume Master volume, 0..1.
 * @property {() => number} getVolume
 */

/** Comfortable default master volume. */
const DEFAULT_VOLUME = 0.8;

/**
 * Build the audio surface. Returns a no-op implementation when Web Audio isn't
 * present so callers never need to feature-detect. Everything routes through a
 * master GainNode so volume + mute are a single knob.
 *
 * @returns {Audio}
 */
export function createAudio() {
	const win = /** @type {any} */ (window);
	/** @type {typeof AudioContext | undefined} */
	const MaybeCtor = win.AudioContext || win.webkitAudioContext;

	if (!MaybeCtor) {
		return {
			ensure() {},
			playNote() {},
			sparkle() {},
			setMuted() {},
			isMuted: () => true,
			setVolume() {},
			getVolume: () => DEFAULT_VOLUME,
		};
	}
	// Narrow once into a non-optional binding the closures below can rely on.
	const Ctor = MaybeCtor;

	/** @type {AudioContext | null} */
	let ac = null;
	/** @type {GainNode | null} */
	let master = null;
	let muted = false;
	let volume = DEFAULT_VOLUME;

	/** Push the current muted/volume state onto the master gain. */
	function applyGain() {
		if (master) master.gain.value = muted ? 0 : volume;
	}

	function ensure() {
		if (!ac) {
			ac = new Ctor();
			master = ac.createGain();
			master.connect(ac.destination);
			applyGain();
		}
		if (ac.state === 'suspended') ac.resume();
	}

	/** @param {number} midi */
	function playNote(midi) {
		if (!ac || !master || muted) return;
		const f = midiToFreq(midi);
		const t = ac.currentTime;
		const out = ac.createGain();
		out.connect(master);
		out.gain.setValueAtTime(0.0001, t);
		out.gain.exponentialRampToValueAtTime(0.5, t + 0.012);
		out.gain.exponentialRampToValueAtTime(0.0008, t + 1.3);
		// Triangle fundamental + two sine harmonics → a soft piano-ish timbre.
		for (const [mult, g] of /** @type {Array<[number, number]>} */ ([
			[1, 1],
			[2, 0.32],
			[3, 0.14],
		])) {
			const osc = ac.createOscillator();
			osc.type = mult === 1 ? 'triangle' : 'sine';
			osc.frequency.value = f * mult;
			const og = ac.createGain();
			og.gain.value = g;
			osc.connect(og);
			og.connect(out);
			osc.start(t);
			osc.stop(t + 1.4);
		}
	}

	function sparkle() {
		if (!ac || !master || muted) return;
		const t = ac.currentTime;
		const osc = ac.createOscillator();
		const g = ac.createGain();
		osc.type = 'sine';
		osc.frequency.setValueAtTime(900, t);
		osc.frequency.exponentialRampToValueAtTime(1800, t + 0.12);
		g.gain.setValueAtTime(0.0001, t);
		g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
		g.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);
		osc.connect(g);
		g.connect(master);
		osc.start(t);
		osc.stop(t + 0.22);
	}

	return {
		ensure,
		playNote,
		sparkle,
		/** @param {boolean} m */
		setMuted(m) {
			muted = m;
			applyGain();
		},
		isMuted: () => muted,
		/** @param {number} v */
		setVolume(v) {
			volume = Math.min(1, Math.max(0, v));
			applyGain();
		},
		getVolume: () => volume,
	};
}
