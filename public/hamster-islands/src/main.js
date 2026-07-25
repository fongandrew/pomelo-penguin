/**
 * Entry point. `start()` wires the canvas, state, effects, input, and loop,
 * builds level 1's world as a backdrop, opens the level-select overlay, and
 * exposes a `window.__game` test hook with deterministic drivers.
 */

import { H, ISLAND_TOP_Y, W } from './constants.js';
import { clampCamX, clampCamY, doJump, restartLevel, selectLevel, update } from './game.js';
import { attachInput } from './input.js';
import { spawnItem } from './items.js';
import { LEVELS } from './levels.js';
import { startLoop } from './loop.js';
import { matter } from './matter.js';
import { draw } from './render.js';
import { createInitialState } from './state.js';
import { createEffects, findUIElements } from './ui.js';
import { buildWorld, islandPerch } from './world.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */

export function start() {
	const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('game'));
	if (!canvas) {
		console.error('hamster-islands: #game canvas not found');
		return;
	}
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		console.error('hamster-islands: 2d context unavailable');
		return;
	}
	const gameCanvas = canvas;
	const renderCtx = ctx;

	const state = createInitialState(0);
	const effects = createEffects(findUIElements());

	/**
	 * The canvas always fills the stage — no letterbox gutters. The world scale
	 * stays "fit W×H" (so the hamster is the same size as it ever was), and any
	 * leftover box simply reveals more world: extra canal on a wide landscape
	 * phone, extra sea below on a tall one.
	 */
	function resize() {
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const stage = gameCanvas.parentElement;
		const cw = Math.max(1, stage ? stage.clientWidth : window.innerWidth);
		const ch = Math.max(1, stage ? stage.clientHeight : window.innerHeight);
		const scale = Math.min(cw / W, ch / H);
		state.view.w = cw / scale;
		state.view.h = ch / scale;
		gameCanvas.style.width = `${cw}px`;
		gameCanvas.style.height = `${ch}px`;
		gameCanvas.width = Math.round(cw * dpr);
		gameCanvas.height = Math.round(ch * dpr);
		// A wider view can push the camera past the world edge.
		state.cam.x = clampCamX(state, state.cam.x);
		state.cam.y = clampCamY(state, state.cam.y);
	}
	resize();
	window.addEventListener('resize', resize);

	// Backdrop world + the level chooser on top.
	buildWorld(state);
	state.mode = 'select';
	effects.setLevelLabel('CHOOSE AN OCEAN');
	effects.showLevelSelect((i) => selectLevel(state, effects, i));

	const teardownInput = attachInput({
		state,
		effects,
		canvas: gameCanvas,
		jleft: document.getElementById('jleft'),
		jright: document.getElementById('jright'),
		restartBtn: document.getElementById('restart-btn'),
		mapBtn: document.getElementById('map-btn'),
		helpBtn: document.getElementById('help-btn'),
		helpCloseBtn: document.getElementById('help-close'),
		hint: document.getElementById('hint'),
		returnZone: document.querySelector('.bottombar'),
		nextBtn: document.getElementById('next-btn'),
		againBtn: document.getElementById('again-btn'),
		oceansBtn: document.getElementById('oceans-btn'),
	});

	const stop = startLoop({
		state,
		tick: (s, dt, now) => update(s, dt, now, effects),
		draw: (s) => draw(renderCtx, s),
	});

	exposeDebug(state, effects, () => {
		teardownInput();
		window.removeEventListener('resize', resize);
		stop();
	});

	console.log('hamster islands booted');
}

/**
 * `window.__game` for e2e tests: live state, pause/resume, a stop teardown,
 * and deterministic drivers (selectLevel, placeHam, spawn, jump, tick).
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
			mode: () => state.mode,
			levelCount: () => LEVELS.length,
			levelId: () => state.level.id,
			checkpoint: () => state.checkpoint,
			inv: () => ({ ...state.inv }),
			invuln: () => state.invuln,
			ham: () => {
				const h = state.ham;
				return h
					? { x: h.position.x, y: h.position.y, vx: h.velocity.x, vy: h.velocity.y }
					: null;
			},
			/** @param {number} i */
			selectLevel(i) {
				selectLevel(state, effects, i);
			},
			restart() {
				restartLevel(state, effects);
			},
			/**
			 * @param {number} x
			 * @param {number} y
			 */
			placeHam(x, y) {
				const { Body } = matter();
				if (!state.ham) return;
				Body.setPosition(state.ham, { x, y });
				Body.setVelocity(state.ham, { x: 0, y: 0 });
			},
			/** Stand the hamster on an island by index (negative = from the end). */
			perchOn(/** @type {number} */ index) {
				const i = index < 0 ? state.level.islands.length + index : index;
				const p = islandPerch(state, i);
				const { Body } = matter();
				if (!state.ham) return;
				Body.setPosition(state.ham, { x: p.x, y: ISLAND_TOP_Y - 60 });
				Body.setVelocity(state.ham, { x: 0, y: 0 });
			},
			/**
			 * @param {import('./items.js').ItemKind} kind
			 * @param {number} x
			 * @param {number} y
			 */
			spawn(kind, x, y) {
				if (state.engine) spawnItem(state.engine.world, kind, x, y);
			},
			/**
			 * @param {number} c Charge 0..1.
			 * @param {number} dir
			 */
			jump(c, dir) {
				state.coyote = 200;
				doJump(state, effects, c, dir);
			},
			/**
			 * Step the simulation by hand (use with pause()).
			 *
			 * @param {number} [frames]
			 * @param {number} [dtMs]
			 */
			tick(frames = 1, dtMs = 16.666) {
				for (let i = 0; i < frames; i++) {
					update(state, dtMs, performance.now(), effects);
				}
			},
			/** @param {number | null} value */
			stubRng(value) {
				state.rng = value === null ? Math.random : () => value;
			},
		},
	};
}
