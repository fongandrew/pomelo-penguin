/**
 * Entry point. `start()` wires the canvas, state, effects, input, and loop,
 * opens the changing station over a backdrop course, and exposes a
 * `window.__game` test hook with deterministic drivers.
 */

import { parseLook, rivalLook } from './bunny.js';
import { H, START_X, W } from './constants.js';
import { generateCourse } from './course.js';
import {
	clampCamX,
	doJump,
	doPickUp,
	doSearch,
	doTake,
	fixedStep,
	makeRunner,
	startRace,
	update,
} from './game.js';
import { attachInput } from './input.js';
import { startLoop } from './loop.js';
import { draw } from './render.js';
import { randomSeed } from './rng.js';
import { createInitialState } from './state.js';
import { createEffects, findUIElements, loadBest, loadLook } from './ui.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').RaceMode} RaceMode */
/** @typedef {import('./ui.js').Effects} Effects */

export function start() {
	const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('game'));
	if (!canvas) {
		console.error('rabbit-race: #game canvas not found');
		return;
	}
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		console.error('rabbit-race: 2d context unavailable');
		return;
	}
	const gameCanvas = canvas;
	const renderCtx = ctx;

	const look = parseLook(loadLook()) ?? { type: 'snow', outfit: 'tee' };
	const state = createInitialState(randomSeed(), look);
	state.bestSolo = loadBest();
	const effects = createEffects(findUIElements());

	/**
	 * The canvas always fills the stage. The world scale is "fit W×H" (zoomed
	 * in a little on narrow screens) and any leftover box reveals more world:
	 * more course on a wide phone, more sky on a tall one.
	 */
	function resize() {
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const stage = gameCanvas.parentElement;
		const cw = Math.max(1, stage ? stage.clientWidth : window.innerWidth);
		const ch = Math.max(1, stage ? stage.clientHeight : window.innerHeight);
		// Narrow portrait screens zoom in to ~700 world px wide rather than
		// shrinking the bunnies to specks; the spare height becomes sky.
		const scale = Math.min(ch / H, Math.max(cw / W, cw / 700));
		state.view.w = cw / scale;
		state.view.h = ch / scale;
		gameCanvas.style.width = `${cw}px`;
		gameCanvas.style.height = `${ch}px`;
		gameCanvas.width = Math.round(cw * dpr);
		gameCanvas.height = Math.round(ch * dpr);
		state.cam.x = clampCamX(state, state.cam.x);
		state.cam.y = H - state.view.h;
	}
	resize();
	window.addEventListener('resize', resize);

	function openStation() {
		state.mode = 'station';
		state.course = generateCourse(state.seed);
		state.runners = [makeRunner(0, 'You', state.look, START_X, null)];
		state.carrot = { at: 'hidden', x: 0, holder: -1, guard: 0 };
		state.spots = state.course.spots.map(() => ({ searched: false, rustleMs: 0 }));
		state.particles = [];
		effects.updateHud(state);
		effects.updateTimer(state);
		effects.showStation(state.look, (l) => {
			state.look = l;
			const me = state.runners[0];
			if (me) me.look = l;
		});
	}

	/** @param {RaceMode} mode */
	function race(mode) {
		effects.unlockAudio();
		startRace(state, effects, mode, randomSeed(), rivalLook(state.look, Math.random));
	}

	openStation();

	const teardownInput = attachInput({
		state,
		effects,
		canvas: gameCanvas,
		jleft: document.getElementById('jleft'),
		jright: document.getElementById('jright'),
		takeBtn: document.getElementById('take-btn'),
		helpBtn: document.getElementById('help-btn'),
		helpCloseBtn: document.getElementById('help-close'),
		hint: document.getElementById('hint'),
	});

	/** @type {[string, () => void][]} */
	const buttons = [
		['solo-btn', () => race('solo')],
		['again-btn', () => race(state.raceMode)],
		['station-btn', openStation],
		['end-station-btn', openStation],
	];
	for (const [id, fn] of buttons) document.getElementById(id)?.addEventListener('click', fn);

	const stop = startLoop({
		state,
		tick: (s, dt) => update(s, dt, effects),
		draw: (s) => draw(renderCtx, s),
	});

	exposeDebug(state, effects, () => {
		teardownInput();
		window.removeEventListener('resize', resize);
		stop();
	});

	console.log('rabbit race booted');
}

/**
 * `window.__game` for e2e tests: live state, pause/resume, a stop teardown,
 * and deterministic drivers.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {() => void} stop
 */
function exposeDebug(state, effects, stop) {
	/** @param {number} i */
	const runner = (i) => {
		const r = state.runners[i];
		if (!r) throw new Error(`no runner ${i}`);
		return r;
	};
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
			raceMode: () => state.raceMode,
			carrot: () => ({ ...state.carrot }),
			course: () => state.course,
			runner: (/** @type {number} */ i) => {
				const r = runner(i);
				return { x: r.x, y: r.y, grounded: r.grounded, hurt: r.hurtMs > 0 };
			},
			/**
			 * Start a race on a fixed seed and skip the countdown.
			 *
			 * @param {RaceMode} mode
			 * @param {number} seed
			 */
			begin(mode, seed) {
				startRace(state, effects, mode, seed, { type: 'cocoa', outfit: 'cape' });
				state.countdownMs = 0;
				state.mode = 'race';
			},
			/**
			 * @param {number} i
			 * @param {number} x
			 */
			teleport(i, x) {
				const r = runner(i);
				r.x = x;
				r.y = 440;
				r.vx = 0;
				r.vy = 0;
				r.grounded = true;
				r.charge = null;
				r.hurtMs = 0;
			},
			/**
			 * @param {number} i
			 * @param {number} c
			 * @param {number} dir
			 */
			jump(i, c, dir) {
				doJump(state, runner(i), effects, c, dir);
			},
			search: (/** @type {number} */ i, /** @type {number} */ spot) =>
				doSearch(state, effects, i, spot),
			pickUp: (/** @type {number} */ i) => doPickUp(state, effects, i),
			take: (/** @type {number} */ i) => doTake(state, effects, i),
			/**
			 * Step the simulation by hand (use with pause()).
			 *
			 * @param {number} [steps]
			 */
			tick(steps = 1) {
				for (let i = 0; i < steps && state.mode === 'race'; i++) fixedStep(state, effects);
			},
		},
	};
}
