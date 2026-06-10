/**
 * Entry point. `start()` wires the canvas, state, effects, input, and loop, then
 * boots the static menu scene and exposes a `window.__game` test hook. Boot
 * order is load-bearing: the view must be sized (resize) before `resetGame`,
 * which reads `view.h` to lay out the islands.
 */

import { PHASE } from './constants.js';
import { attachInput } from './input.js';
import { startLoop } from './loop.js';
import { draw } from './render.js';
import { loadSprites } from './sprites.js';
import { createInitialState, resetGame, startGame } from './state.js';
import { createEffects, findUIElements } from './ui.js';
import { update } from './update.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */

export function start() {
	const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('game'));
	if (!canvas) {
		console.error('jumpy-chick: #game canvas not found');
		return;
	}
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		console.error('jumpy-chick: 2d context unavailable');
		return;
	}
	// Narrow once for the closures below — TS doesn't carry guard-narrowing into
	// nested function bodies.
	const gameCanvas = canvas;
	const renderCtx = ctx;

	const state = createInitialState();
	const effects = createEffects(findUIElements());

	// Kick off hand-drawn art loading. Fire-and-forget: the render loop falls
	// back to vector art until each rig's images finish, so a missing or slow
	// asset never blocks boot or stalls a frame.
	void loadSprites();

	function resize() {
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const w = window.innerWidth;
		const h = window.innerHeight;
		state.view.dpr = dpr;
		state.view.w = w;
		state.view.h = h;
		gameCanvas.width = w * dpr;
		gameCanvas.height = h * dpr;
		gameCanvas.style.width = w + 'px';
		gameCanvas.style.height = h + 'px';
		renderCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
	}
	resize();
	window.addEventListener('resize', resize);

	// Persisted best score.
	state.best = effects.readBest();
	effects.setBest(state.best);

	// Static menu scene.
	resetGame(state, effects);
	effects.renderLives(state.lives);
	state.phase = PHASE.MENU;
	state.chick.vx = 0;

	const teardownInput = attachInput({
		state,
		effects,
		canvas: gameCanvas,
		startBtn: document.getElementById('start-btn'),
		restartBtn: document.getElementById('restart-btn'),
	});

	const stop = startLoop({
		state,
		tick: (s, dt) => update(s, dt, effects),
		draw: (s, now) => draw(renderCtx, s, now),
	});

	exposeDebug(state, effects, () => {
		teardownInput();
		window.removeEventListener('resize', resize);
		stop();
	});

	console.log('jumpy chick booted');
}

/**
 * Expose a `window.__game` hook for e2e tests: live state, pause/resume, a stop
 * teardown, and deterministic drivers (start, placeChick, tick, stubRng).
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {() => void} stop
 */
function exposeDebug(state, effects, stop) {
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
			lives: () => state.lives,
			chick: () => ({
				x: state.chick.x,
				y: state.chick.y,
				vx: state.chick.vx,
				vy: state.chick.vy,
				onGround: state.chick.onGround,
			}),
			start() {
				startGame(state, effects);
			},
			/**
			 * @param {number} x
			 * @param {number} y
			 * @param {number} [vx]
			 * @param {number} [vy]
			 */
			placeChick(x, y, vx = 0, vy = 0) {
				Object.assign(state.chick, { x, y, vx, vy });
			},
			/** @param {number} [dt] */
			tick(dt = 0.016) {
				update(state, dt, effects);
			},
			/** @param {number | null} value */
			stubRng(value) {
				state.rng = value === null ? Math.random : () => value;
			},
			/** @param {number} n */
			setLives(n) {
				state.lives = n;
			},
			/** @param {import('./state.js').Phase} p */
			setPhase(p) {
				state.phase = p;
			},
		},
	};
}
