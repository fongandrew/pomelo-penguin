/**
 * Entry point. `start()` resolves the DOM, builds the threaded `state`, audio,
 * confetti, and game controller, wires input, then boots the first round (after
 * a double rAF so the scroll surface has laid out and the confetti backing
 * store can be sized to it). Also exposes a `window.__game` hook for e2e tests.
 */

import { createAudio } from './audio.js';
import { createConfetti } from './confetti.js';
import { createGame } from './game.js';
import { attachInput } from './input.js';
import { createInitialState } from './state.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Els} Els */

/**
 * Resolve a required element by id, narrowing its type. Throws if missing so a
 * broken page fails loudly rather than silently no-op'ing.
 *
 * @template {Element} T
 * @param {string} id
 * @param {new () => T} ctor
 * @returns {T}
 */
function el(id, ctor) {
	const node = document.getElementById(id);
	if (!(node instanceof ctor)) {
		throw new Error(`find-froggy: #${id} missing or wrong type`);
	}
	return node;
}

export function start() {
	/** @type {Els} */
	const els = {
		play: el('play', HTMLElement),
		sizer: el('sizer', HTMLElement),
		world: el('world', HTMLElement),
		scene: /** @type {SVGSVGElement} */ (
			/** @type {unknown} */ (document.getElementById('scene'))
		),
		houseEl: el('house', HTMLElement),
		winEl: el('win', HTMLElement),
		hintBtn: el('hint', HTMLButtonElement),
		confetti: el('confetti', HTMLCanvasElement),
	};
	if (!(els.scene instanceof SVGSVGElement)) {
		throw new Error('find-froggy: #scene missing');
	}

	const state = createInitialState(els);
	const audio = createAudio();
	const confetti = createConfetti(els.confetti, state.reduce);
	const game = createGame(state, audio, confetti);
	const teardown = attachInput({ state, game, audio, confetti });

	exposeDebug(state, game, () => {
		teardown();
	});

	// Two rAFs: let the flex layout settle so `#play` reports its real size
	// before we size the confetti canvas and lay out the first board.
	requestAnimationFrame(() =>
		requestAnimationFrame(() => {
			confetti.resize();
			game.newGame();
		}),
	);

	console.log('find froggy booted');
}

/**
 * Expose `window.__game` for e2e tests: the live state, a deterministic tap by
 * critter index, a target finder, new-game/zoom drivers, and a stop teardown.
 *
 * @param {State} state
 * @param {ReturnType<import('./game.js').createGame>} game
 * @param {() => void} stop
 */
function exposeDebug(state, game, stop) {
	const win = /** @type {Window & { __game?: object }} */ (window);
	win.__game = {
		state,
		stop,
		debug: {
			found: () => state.found,
			targetHex: () => state.targetHex,
			scale: () => state.scale,
			/** Count of unfound target babies still on the board. */
			remaining: () => state.creatures.filter((c) => c.isTarget && !c.found).length,
			/** Total live critters. */
			count: () => state.creatures.length,
			newGame: () => game.newGame(),
			showHint: () => game.showHint(),
			/** @param {number} ns */
			setZoom: (ns) => game.setZoom(ns),
			/** Click the next unfound target (returns false if none left). */
			tapTarget() {
				const t = state.creatures.find((c) => c.isTarget && !c.found);
				if (!t) return false;
				t.el.click();
				return true;
			},
		},
	};
}
