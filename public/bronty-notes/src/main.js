/**
 * Entry point. `start()` wires the canvas, state, effects, audio, input, and
 * loop, then boots the static menu scene and exposes a `window.__game` test
 * hook. Boot order is load-bearing: the view must be sized (resize) before
 * `resetGame`, which reads `view`/`layout` to lay out the staff and Bronty.
 */

import { createAudio } from './audio.js';
import { attachInput, pressNote } from './input.js';
import { startLoop } from './loop.js';
import { draw } from './render.js';
import {
	createInitialState,
	goToLevelSelect,
	goToPractice,
	resetGame,
	setMode,
	startGame,
} from './state.js';
import { createEffects, findUIElements } from './ui.js';
import { update } from './update.js';
import { computeLayout } from './view.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */
/** @typedef {import('./audio.js').Audio} Audio */

export function start() {
	const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('cv'));
	if (!canvas) {
		console.error('bronty-notes: #cv canvas not found');
		return;
	}
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		console.error('bronty-notes: 2d context unavailable');
		return;
	}
	const gameCanvas = canvas;
	const renderCtx = ctx;

	const state = createInitialState();
	const els = findUIElements();
	const effects = createEffects(els);
	const audio = createAudio();

	function resize() {
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const w = gameCanvas.clientWidth || window.innerWidth;
		const h = gameCanvas.clientHeight || window.innerHeight;
		state.view.dpr = dpr;
		state.view.w = w;
		state.view.h = h;
		gameCanvas.width = Math.round(w * dpr);
		gameCanvas.height = Math.round(h * dpr);
		renderCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
		state.layout = computeLayout(state.view, state.clef);
		checkOrientation();
	}

	/**
	 * Toggle the portrait "turn me sideways" interstitial (spec §3). Also attempt
	 * the Screen Orientation API lock where supported — the interstitial is the
	 * reliable fallback when the lock is unavailable or rejected.
	 */
	function checkOrientation() {
		const portrait =
			window.innerHeight > window.innerWidth &&
			Math.min(window.innerWidth, window.innerHeight) < 820;
		els.rotate?.classList.toggle('hidden', !portrait);
		const orientation = /** @type {any} */ (screen).orientation;
		if (portrait && orientation?.lock) {
			// Best-effort; rejects without fullscreen on most browsers — that's fine.
			Promise.resolve(orientation.lock('landscape')).catch(() => {});
		}
	}

	resize();
	window.addEventListener('resize', resize);
	window.addEventListener('orientationchange', resize);

	// iPad Safari often reports the canvas's pre-layout size during the initial
	// synchronous resize() above — with `position: fixed; inset: 0` + viewport-fit
	// cover the box isn't final when this deferred module runs, so the backing
	// store ends up too small and the browser upscales the bitmap (staff + Bronty
	// render zoomed-in until a rotation forces a recompute). A ResizeObserver fires
	// once the canvas box is actually laid out, and on every later size change, so
	// the view always tracks the real canvas dimensions.
	const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
	ro?.observe(gameCanvas);

	// Apply persisted audio settings before any sound plays.
	const muted = effects.readMuted();
	const volume = effects.readVolume();
	audio.setMuted(muted);
	audio.setVolume(volume);
	effects.setMuteUI(muted);
	effects.setVolumeUI(volume);

	// Restore the persisted play mode.
	state.mode = effects.readMode();

	// Home screen is the song picker (resetGame builds the keyboard for the
	// default level's clef so the staff behind it is laid out).
	resetGame(state, effects);
	goToLevelSelect(state, effects);

	const teardownInput = attachInput({
		state,
		effects,
		audio,
		keyboard: els.keyboard ?? document.createElement('div'),
		levelGrid: els.levelGrid,
		modeSeg: els.modeSeg,
		backBtn: els.backBtn,
		againBtn: els.againBtn,
		levelsBtn: els.levelsBtn,
		practiceBtn: els.practiceBtn,
		practiceBackBtn: els.practiceBackBtn,
		practiceClefSeg: els.practiceClefSeg,
		muteBtn: els.muteBtn,
		volumeSlider: els.volumeSlider,
		showStaffToggle: els.showStaffToggle,
	});

	const stop = startLoop({
		state,
		tick: (s, dt) => update(s, dt, effects),
		draw: (s) => draw(renderCtx, s),
	});

	exposeDebug(state, effects, audio, () => {
		teardownInput();
		window.removeEventListener('resize', resize);
		window.removeEventListener('orientationchange', resize);
		ro?.disconnect();
		stop();
	});

	console.log('bronty notes booted');
}

/**
 * Expose a `window.__game` hook for e2e tests: live state, pause/resume, a stop
 * teardown, and deterministic drivers.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {Audio} audio
 * @param {() => void} stop
 */
function exposeDebug(state, effects, audio, stop) {
	const win = /** @type {Window & { __game?: object }} */ (window);
	win.__game = {
		state,
		pause() {
			state.paused = true;
		},
		resume() {
			state.paused = false;
		},
		stop,
		debug: {
			phase: () => state.phase,
			score: () => state.score,
			streak: () => state.streak,
			bestStreak: () => state.bestStreak,
			clock: () => state.clock,
			leaves: () => state.leaves.map((l) => ({ name: l.name, t: l.tAtLine, state: l.state })),
			/** @param {number} [levelId] */
			start(levelId) {
				startGame(state, effects, levelId);
			},
			select() {
				goToLevelSelect(state, effects);
			},
			practice() {
				goToPractice(state, effects);
			},
			clef: () => state.clef,
			mode: () => state.mode,
			/** @param {import('./state.js').Mode} m */
			setMode(m) {
				setMode(state, effects, m);
			},
			currentIndex: () => state.currentIndex,
			/** @param {number} midi */
			press(midi) {
				return pressNote(state, midi, effects, audio);
			},
			/** @param {number} t */
			setClock(t) {
				state.clock = t;
			},
			/** @param {number} [dt] */
			tick(dt = 0.016) {
				update(state, dt, effects);
			},
			/** @param {import('./state.js').Phase} p */
			setPhase(p) {
				state.phase = p;
			},
		},
	};
}
