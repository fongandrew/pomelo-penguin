/**
 * Recorded cat sound effects. Three short m4a clips under `./assets/`, one
 * picked at random each time the chick stomps a cat. We decode them into Web
 * Audio buffers and play through a single shared `AudioContext`: one gesture
 * `unlock()` covers every clip, overlapping stomps mix for free, and there's no
 * per-`<audio>`-element autoplay dance. The whole module is null-guarded so it
 * degrades to a no-op where Web Audio / `fetch` are unavailable (jsdom under
 * vitest), letting the rest of the game be exercised silently. `unlock()` must
 * be called from a user gesture to satisfy mobile autoplay policies.
 */

/** Cat clips, app-relative so they resolve at `/` or `/jumpy-chick/`. */
const CLIP_URLS = ['./assets/cat-1.m4a', './assets/cat-2.m4a', './assets/cat-3.m4a'];

/** Playback gain for a stomp — a touch under unity so it doesn't clip. */
const CAT_GAIN = 0.9;

/**
 * @typedef {object} Audio
 * @property {() => void} unlock Create/resume the context + kick off decoding (call on a gesture).
 * @property {() => void} playCat Play a random cat clip; no-op until clips have decoded.
 */

/**
 * Build the cat-sound surface. Returns a no-op implementation when Web Audio
 * isn't present so callers never need to feature-detect.
 *
 * @returns {Audio}
 */
export function createAudio() {
	const win = /** @type {any} */ (window);
	/** @type {typeof AudioContext | undefined} */
	const Ctor = win.AudioContext || win.webkitAudioContext;

	if (!Ctor || typeof fetch === 'undefined') {
		return { unlock() {}, playCat() {} };
	}
	// Re-bind post-guard so the closures below see a non-undefined constructor
	// (TS doesn't carry the truthiness narrowing into nested function bodies).
	const AudioCtor = Ctor;

	/** @type {AudioContext | null} */
	let ctx = null;
	/** Decoded clips, filled in as fetches resolve (null = failed/not-yet). */
	/** @type {(AudioBuffer | null)[]} */
	const buffers = [];
	let loadStarted = false;

	/**
	 * Fetch + decode every clip once, into `buffers`.
	 *
	 * @param {AudioContext} actx
	 */
	function load(actx) {
		if (loadStarted) return;
		loadStarted = true;
		CLIP_URLS.forEach((url, i) => {
			buffers[i] = null;
			fetch(url)
				.then((r) => r.arrayBuffer())
				.then((data) => actx.decodeAudioData(data))
				.then((decoded) => {
					buffers[i] = decoded;
				})
				.catch(() => {
					// Clip missing or undecodable — stay silent for that slot.
					buffers[i] = null;
				});
		});
	}

	function unlock() {
		if (!ctx) {
			try {
				ctx = new AudioCtor();
			} catch {
				return;
			}
			load(ctx);
		}
		if (ctx.state === 'suspended') ctx.resume();
	}

	function playCat() {
		const actx = ctx;
		if (!actx) return;
		if (actx.state === 'suspended') actx.resume();
		const ready = /** @type {AudioBuffer[]} */ (buffers.filter(Boolean));
		if (!ready.length) return;
		const buf = ready[Math.floor(Math.random() * ready.length)];
		if (!buf) return;
		const src = actx.createBufferSource();
		src.buffer = buf;
		const gain = actx.createGain();
		gain.gain.value = CAT_GAIN;
		src.connect(gain).connect(actx.destination);
		src.start();
	}

	return { unlock, playCat };
}
