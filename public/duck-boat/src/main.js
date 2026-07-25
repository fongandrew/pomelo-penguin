/**
 * Entry point. `start()` resolves the DOM, builds state + audio, wires input,
 * sizes the three canvases, starts the loop, and exposes the `window.__game`
 * test hook. World generation waits for the intro tap (see `begin`).
 */

import { createAudio } from './audio.js';
import { MINI } from './constants.js';
import { begin, finishShift, newShift, update } from './game.js';
import { attachInput } from './input.js';
import { startLoop } from './loop.js';
import { renderMap, renderMini } from './map.js';
import { render } from './render.js';
import { createInitialState, parcelsLeft, parcelValue } from './state.js';
import { closeMap, findEls, openMap, renderHUD } from './ui.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./audio.js').Audio} Audio */

export function start() {
	/** @type {import('./state.js').Els} */
	let els;
	try {
		els = findEls();
	} catch (err) {
		console.error(err);
		return;
	}
	const ctx = els.game.getContext('2d');
	const bctx = els.bigmap.getContext('2d');
	const mctx = els.minicanvas.getContext('2d');
	if (!ctx || !bctx || !mctx) {
		console.error('duck-boat: 2d context unavailable');
		return;
	}

	const state = createInitialState(els);
	const audio = createAudio();

	function resize() {
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const w = window.innerWidth,
			h = window.innerHeight;
		state.view.dpr = dpr;
		state.view.w = w;
		state.view.h = h;
		els.game.width = w * dpr;
		els.game.height = h * dpr;
		els.game.style.width = w + 'px';
		els.game.style.height = h + 'px';
		const mw = Math.min(w - 28, 560),
			mh = Math.min(h - 190, mw * 0.9);
		els.bigmap.width = mw * dpr;
		els.bigmap.height = mh * dpr;
		els.bigmap.style.width = mw + 'px';
		els.bigmap.style.height = mh + 'px';
		// narrow phones give the minimap less of the top row so the HUD chip,
		// which shares it, keeps its readable size
		const miniW = Math.min(MINI, Math.round(w * 0.3)),
			miniH = Math.round(miniW * 0.82);
		els.minicanvas.width = miniW * dpr;
		els.minicanvas.height = miniH * dpr;
		els.minicanvas.style.width = miniW + 'px';
		els.minicanvas.style.height = miniH + 'px';
	}
	resize();
	window.addEventListener('resize', resize);

	const teardownInput = attachInput(state, audio);

	const stop = startLoop({
		state,
		tick: (s, dt, now) => {
			if (s.started && !s.paused) update(s, dt, now, audio);
		},
		draw: (s, now) => {
			if (s.started) render(ctx, s, now);
			const mapOpen = els.mapview.classList.contains('open');
			if (mapOpen && s.started) renderMap(bctx, s, now);
			if (s.started && !mapOpen) {
				els.minimap.style.display = 'block';
				renderMini(mctx, s);
			} else {
				els.minimap.style.display = 'none';
			}
			renderHUD(s);
		},
	});

	exposeDebug(state, audio, () => {
		teardownInput();
		window.removeEventListener('resize', resize);
		stop();
	});

	console.log('duck boat booted');
}

/**
 * Expose a `window.__game` hook for e2e tests: live state, a stop teardown,
 * and deterministic drivers (begin/teleport/tick) so specs can play a shift
 * without real-time steering.
 *
 * @param {State} state
 * @param {Audio} audio
 * @param {() => void} stop
 */
function exposeDebug(state, audio, stop) {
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
			begin() {
				begin(state, audio);
			},
			started: () => state.started,
			paused: () => state.paused,
			shift: () => state.shift,
			money: () => state.money,
			parcelsLeft: () => parcelsLeft(state),
			carriedCount: () => state.parcels.filter((p) => p.state === 'carried').length,
			/** Job list with pickup/drop-off water coordinates. */
			jobs: () =>
				state.parcels.map((p) => ({
					item: p.item,
					sender: p.sender.name,
					receiver: p.receiver.name,
					state: p.state,
					value: parcelValue(p),
					from: { x: p.from.x, y: p.from.y },
					to: { x: p.to.x, y: p.to.y },
				})),
			openMap() {
				openMap(state);
			},
			closeMap() {
				closeMap(state);
			},
			mapOpen: () => state.els.mapview.classList.contains('open'),
			/** @param {import('./constants.js').MapSize} size */
			setMapSize(size) {
				state.mapSize = size;
				newShift(state, true);
			},
			/** @param {boolean} [sameShift] */
			newShift(sameShift) {
				newShift(state, sameShift);
			},
			/**
			 * @param {number} x
			 * @param {number} y
			 */
			teleport(x, y) {
				state.duck.x = x;
				state.duck.y = y;
				state.duck.vx = state.duck.vy = 0;
			},
			/** @param {number} [dt] */
			tick(dt = 0.016) {
				update(state, dt, performance.now(), audio);
			},
			finish() {
				finishShift(state, audio);
			},
		},
	};
}
