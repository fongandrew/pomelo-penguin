/**
 * Input: the `jump()` action and `attachInput()` which wires every pointer,
 * touch, keyboard, and button listener and returns a teardown for tests. The
 * keydown handler re-asserts `isHolding` on *every* keydown (including OS
 * auto-repeat) to recover from a desynced hold, but only triggers a jump on the
 * first, non-repeat press.
 */

import { JUMP_VEL, PHASE } from './constants.js';
import { startGame } from './state.js';
import { forwardVel } from './view.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */

/**
 * Handle a jump input. From the menu this starts the game; while game-over it's
 * ignored (the overlay button restarts). A launched (knocked-back) chick is not
 * controllable, so jumps are ignored to protect the knockback arc.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function jump(state, effects) {
	if (state.phase === PHASE.MENU) {
		startGame(state, effects);
		return;
	}
	if (state.phase === PHASE.OVER) {
		return;
	}
	const { chick } = state;
	if (chick.launched) return;
	if (chick.onGround || chick.coyoteTime > 0) {
		chick.vy = JUMP_VEL;
		chick.onGround = false;
		chick.coyoteTime = 0;
		chick.flapTime = 0.3;
		// Tiny forward boost feels good.
		chick.vx = Math.max(chick.vx, forwardVel(state));
	} else {
		// Buffer the jump — if the chick lands within a short window, auto-jump.
		chick.jumpBuffer = 0.18;
	}
}

/**
 * @typedef {object} InputTargets
 * @property {State} state
 * @property {Effects} effects
 * @property {HTMLCanvasElement} canvas
 * @property {HTMLElement | null} startBtn
 * @property {HTMLElement | null} restartBtn
 */

/**
 * Wire all input listeners. Returns a teardown that removes every listener.
 *
 * @param {InputTargets} targets
 * @returns {() => void}
 */
export function attachInput({ state, effects, canvas, startBtn, restartBtn }) {
	/** @type {Array<() => void>} */
	const cleanups = [];

	/**
	 * @param {EventTarget} target
	 * @param {string} type
	 * @param {EventListener} handler
	 * @param {AddEventListenerOptions} [options]
	 */
	const on = (target, type, handler, options) => {
		target.addEventListener(type, handler, options);
		cleanups.push(() => target.removeEventListener(type, handler, options));
	};

	/** @param {Event} e */
	const onPress = (e) => {
		e.preventDefault();
		// First real gesture also primes audio (mobile autoplay unlock).
		effects.unlockAudio();
		state.isHolding = true;
		jump(state, effects);
	};
	const onRelease = () => {
		state.isHolding = false;
	};

	on(canvas, 'touchstart', onPress, { passive: false });
	on(canvas, 'touchend', onRelease);
	on(canvas, 'touchcancel', onRelease);
	on(canvas, 'mousedown', onPress);
	on(canvas, 'mouseup', onRelease);
	on(canvas, 'mouseleave', onRelease);

	/** @param {Event} e */
	const onKeyDown = (e) => {
		const ke = /** @type {KeyboardEvent} */ (e);
		if (ke.code === 'Space' || ke.code === 'ArrowUp') {
			e.preventDefault();
			effects.unlockAudio();
			// Re-assert hold on every keydown (incl. OS auto-repeat) so a held key
			// keeps the flap alive even if isHolding desynced to false. Jump only
			// on the first press, not on repeats.
			state.isHolding = true;
			if (!ke.repeat) jump(state, effects);
		}
	};
	/** @param {Event} e */
	const onKeyUp = (e) => {
		const ke = /** @type {KeyboardEvent} */ (e);
		if (ke.code === 'Space' || ke.code === 'ArrowUp') {
			state.isHolding = false;
		}
	};
	on(window, 'keydown', onKeyDown);
	on(window, 'keyup', onKeyUp);

	/** @param {Event} e */
	const onStart = (e) => {
		e.stopPropagation();
		effects.unlockAudio();
		startGame(state, effects);
	};
	/** @param {Event} e */
	const onStartTouch = (e) => {
		e.stopPropagation();
		e.preventDefault();
		effects.unlockAudio();
		startGame(state, effects);
	};
	if (startBtn) {
		on(startBtn, 'click', onStart);
		on(startBtn, 'touchstart', onStartTouch, { passive: false });
	}
	if (restartBtn) {
		on(restartBtn, 'click', onStart);
		on(restartBtn, 'touchstart', onStartTouch, { passive: false });
	}

	return () => {
		for (const cleanup of cleanups) cleanup();
	};
}
