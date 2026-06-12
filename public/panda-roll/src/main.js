/**
 * Entry point. `start()` wires the canvas, state, renderer, HUD, audio,
 * input and loop, then exposes the `window.__game` test hook. The sim
 * (update.js + physics.js) never touches the DOM; render/HUD/audio consume
 * `state` + `state.events` each frame and main clears the event queue.
 */

import { createAudio } from './audio.js';
import { buildCourse } from './course.js';
import { createHud, findUIElements } from './hud.js';
import { attachInput } from './input.js';
import { startLoop } from './loop.js';
import { createRenderer } from './render.js';
import { createState, pauseRun, quitToTitle, resumeRun, startRun, toggleTuck } from './state.js';
import { heightAt } from './terrain.js';
import { update } from './update.js';

/** @typedef {import('./state.js').State} State */

export function start() {
	const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('cv'));
	if (!canvas) {
		console.error('panda-roll: #cv canvas not found');
		return;
	}

	const state = createState(buildCourse());
	const els = findUIElements();
	const hud = createHud(els);
	const audio = createAudio();
	const renderer = createRenderer(canvas, state);

	if (els.muteBtn) els.muteBtn.textContent = audio.getMuted() ? '🔇' : '🔊';

	function resize() {
		const w = canvas?.clientWidth || window.innerWidth;
		const h = canvas?.clientHeight || window.innerHeight;
		renderer?.resize(w, h);
		checkOrientation();
	}

	/**
	 * Landscape-only (spec §10): show the rotate interstitial on portrait
	 * phones and best-effort lock the orientation where the API allows it.
	 */
	function checkOrientation() {
		const portrait =
			window.innerHeight > window.innerWidth &&
			Math.min(window.innerWidth, window.innerHeight) < 820;
		els.rotate?.classList.toggle('hidden', !portrait);
		const orientation = /** @type {any} */ (screen).orientation;
		if (portrait && orientation?.lock) {
			Promise.resolve(orientation.lock('landscape')).catch(() => {});
		}
	}

	resize();
	window.addEventListener('resize', resize);
	window.addEventListener('orientationchange', resize);
	const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
	ro?.observe(canvas);

	// Auto-pause when the tab hides mid-run.
	function onVisibility() {
		if (document.hidden) pauseRun(state);
	}
	document.addEventListener('visibilitychange', onVisibility);

	const teardownInput = attachInput({ state, els, audio });

	const stop = startLoop({
		state,
		tick: (s, dt) => update(s, dt),
		draw: (s, dt, now) => {
			renderer?.draw(s, dt, now);
			hud.sync(s);
			audio.consume(s.events);
			s.events.length = 0;
		},
	});

	exposeDebug(state, () => {
		teardownInput();
		window.removeEventListener('resize', resize);
		window.removeEventListener('orientationchange', resize);
		document.removeEventListener('visibilitychange', onVisibility);
		ro?.disconnect();
		stop();
	});

	console.log('panda roll booted');
}

/**
 * `window.__game` for e2e tests: live state plus deterministic drivers
 * (Playwright reads game state instead of pixels, per repo convention).
 *
 * @param {State} state
 * @param {() => void} stop
 */
function exposeDebug(state, stop) {
	const win = /** @type {Window & { __game?: object }} */ (window);
	win.__game = {
		state,
		stop,
		debug: {
			phase: () => state.phase,
			start() {
				startRun(state);
			},
			pause() {
				pauseRun(state);
			},
			resume() {
				resumeRun(state);
			},
			quit() {
				quitToTitle(state);
			},
			toggleTuck() {
				toggleTuck(state);
			},
			/** @param {Partial<State['input']>} patch */
			setInput(patch) {
				Object.assign(state.input, patch);
			},
			/** @param {Partial<State['panda']>} patch */
			setPanda(patch) {
				Object.assign(state.panda, patch);
			},
			/** Teleport along the course, snapped to the ground. @param {number} z */
			warpTo(z) {
				state.panda.z = z;
				state.panda.y = heightAt(state.course, state.panda.x, z) + 0.8;
				state.panda.grounded = true;
			},
			/**
			 * Deterministic sim tick — works even while paused so tests can
			 * freeze RAF-time and drive by hand.
			 * @param {number} [dt]
			 */
			tick(dt = 0.016) {
				const wasPaused = state.phase === 'paused';
				if (wasPaused) state.phase = 'playing';
				update(state, dt);
				if (wasPaused && state.phase === 'playing') state.phase = 'paused';
			},
			pos: () => ({ x: state.panda.x, y: state.panda.y, z: state.panda.z }),
			speed: () => Math.hypot(state.panda.vx, state.panda.vz),
			clock: () => state.clock,
			result: () => state.result,
			collectedCount: () => state.collected.filter(Boolean).length,
		},
	};
}
