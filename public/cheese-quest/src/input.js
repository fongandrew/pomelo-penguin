/**
 * Input controller — owns the held-keys map and the tap-vs-hold state machine.
 * Decouples DOM event sources from logic: keyboard listeners (here),
 * on-screen gamepad (Phase 9), and Playwright tests all funnel through the
 * same `pressDirection` / `releaseDirection` / `pressAttack` API.
 *
 * Tap-vs-hold model (matches the phase-3 doc and the POC):
 *   - On keydown of a NEW direction: rotate immediately (no step).
 *   - On keydown matching current facing: queue a single-tile tap-step.
 *   - Hold past `tapThresholdMs`: getMoveDirection returns it for continuous movement.
 */

import { advanceDialogue } from './dialogue.js';
import { doorThroughDir } from './world.js';

/** @typedef {import('./world.js').Direction} Direction */
/** @typedef {import('./world.js').State} State */

/** @type {Record<string, Direction>} */
const KEY_TO_DIR = {
	ArrowUp: 'up',
	ArrowDown: 'down',
	ArrowLeft: 'left',
	ArrowRight: 'right',
	KeyW: 'up',
	KeyS: 'down',
	KeyA: 'left',
	KeyD: 'right',
};

const ATTACK_KEYS = new Set(['Space']);

/**
 * @typedef {object} InputController
 * @property {(dir: Direction) => void} pressDirection
 * @property {(dir: Direction) => void} releaseDirection
 * @property {() => void} pressAttack
 * @property {() => void} releaseAttack
 * @property {() => void} pressDialogueAdvance  No-op unless `state.dialogue.active`. Used by Enter, which is dialogue-only.
 * @property {(now: number) => Direction | null} getMoveDirection
 * @property {() => Direction | null} consumeTapMove
 * @property {() => boolean} consumeAttack
 * @property {() => void} releaseAll
 * @property {() => boolean} isHeld  True if any direction key is currently held.
 */

/**
 * @param {State} state
 * @returns {InputController}
 */
export function createInputController(state) {
	/** @type {Set<Direction>} */
	const held = new Set();
	/** @type {Map<Direction, number>} */
	const keyDownAt = new Map();
	/** @type {Direction | null} */
	let tapMoveQueued = null;
	let attackQueued = false;

	/** @param {Direction} dir */
	function pressDirection(dir) {
		if (held.has(dir)) return; // ignore re-fires (OS key-repeat, gamepad)
		// While the dialogue overlay is active, swallow direction inputs entirely
		// — only Space / Enter / the on-screen attack button advance dialogue, so
		// arrow keys and the d-pad don't accidentally skip lines while the kid is
		// reading. Drop the press without queueing a step or rotation.
		if (state.dialogue.active) return;
		held.add(dir);
		keyDownAt.set(dir, performance.now());

		const lobster = state.lobster;
		// On a door, pressing the through-direction always exits — bypass the
		// "tap to turn vs tap to step" distinction. Otherwise the player would
		// have to step off and back on to leave the room they just entered.
		const through = doorThroughDir(state.currentRoom, lobster.tileX, lobster.tileY);
		if (through === dir) {
			lobster.facing = dir;
			tapMoveQueued = dir;
			return;
		}

		if (lobster.facing === dir) {
			// Press in the direction we're already facing — queue a single-tile
			// step. Drained in render(); feels instant because it doesn't wait
			// for a tick boundary.
			tapMoveQueued = dir;
		} else {
			// Different direction → rotate immediately. If the key stays down
			// past the threshold, getMoveDirection() picks it up for continuous
			// movement.
			lobster.facing = dir;
		}
	}

	/** @param {Direction} dir */
	function releaseDirection(dir) {
		held.delete(dir);
		keyDownAt.delete(dir);
	}

	function pressAttack() {
		if (state.dialogue.active) {
			advanceDialogue(state, performance.now());
			return;
		}
		attackQueued = true;
	}

	function pressDialogueAdvance() {
		if (!state.dialogue.active) return;
		advanceDialogue(state, performance.now());
	}

	function releaseAttack() {
		// Phase 3: no-op. Attack is a one-shot. Phase 6 may extend.
	}

	/**
	 * Returns the most-recently-pressed held direction whose hold duration
	 * has crossed `state.tapThresholdMs`. Quick taps return null here — they
	 * either rotate (via keydown) or step once (via tapMoveQueued).
	 *
	 * @param {number} now
	 * @returns {Direction | null}
	 */
	function getMoveDirection(now) {
		/** @type {Direction | null} */
		let best = null;
		let bestTime = -Infinity;
		for (const dir of held) {
			const downAt = keyDownAt.get(dir);
			if (downAt === undefined) continue;
			const heldFor = now - downAt;
			if (heldFor >= state.tapThresholdMs && downAt > bestTime) {
				best = dir;
				bestTime = downAt;
			}
		}
		return best;
	}

	function consumeTapMove() {
		const out = tapMoveQueued;
		tapMoveQueued = null;
		return out;
	}

	function consumeAttack() {
		const out = attackQueued;
		attackQueued = false;
		return out;
	}

	function releaseAll() {
		held.clear();
		keyDownAt.clear();
	}

	function isHeld() {
		return held.size > 0;
	}

	return {
		pressDirection,
		releaseDirection,
		pressAttack,
		releaseAttack,
		pressDialogueAdvance,
		getMoveDirection,
		consumeTapMove,
		consumeAttack,
		releaseAll,
		isHeld,
	};
}

/**
 * Wire keyboard events to a controller. Returns a teardown function for tests.
 *
 * @param {InputController} controller
 * @returns {() => void}
 */
export function installKeyboard(controller) {
	// When the player has a slider/input focused, let the native control consume
	// arrow keys (the sliders themselves use them for tuning). Otherwise we
	// intercept and preventDefault — without preventDefault, held arrows scroll
	// the page.
	const shouldYieldToFocus = () => {
		const el = document.activeElement;
		if (!el) return false;
		const tag = el.tagName;
		return (
			tag === 'INPUT' ||
			tag === 'TEXTAREA' ||
			tag === 'SELECT' ||
			/** @type {HTMLElement} */ (el).isContentEditable
		);
	};

	/** @param {KeyboardEvent} e */
	const onKeyDown = (e) => {
		if (shouldYieldToFocus()) return;
		// Enter is dialogue-only: advances when the overlay is active, otherwise
		// no-op (we don't want Enter to fire attacks since that's Space's job).
		// Handled before direction routing so it can't get swallowed.
		if (e.code === 'Enter' || e.key === 'Enter') {
			e.preventDefault();
			if (!e.repeat) controller.pressDialogueAdvance();
			return;
		}
		const dir = KEY_TO_DIR[e.code] ?? KEY_TO_DIR[e.key];
		if (dir) {
			// Always preventDefault for game keys, even on OS key-repeat —
			// otherwise held arrows scroll the page. The controller separately
			// ignores re-fires of held keys (so the held timer doesn't reset).
			e.preventDefault();
			if (!e.repeat) controller.pressDirection(dir);
			return;
		}
		if (ATTACK_KEYS.has(e.code) || e.key === ' ') {
			e.preventDefault();
			if (!e.repeat) controller.pressAttack();
		}
	};
	/** @param {KeyboardEvent} e */
	const onKeyUp = (e) => {
		if (shouldYieldToFocus()) return;
		const dir = KEY_TO_DIR[e.code] ?? KEY_TO_DIR[e.key];
		if (dir) {
			controller.releaseDirection(dir);
			e.preventDefault();
			return;
		}
		if (ATTACK_KEYS.has(e.code) || e.key === ' ') {
			controller.releaseAttack();
			e.preventDefault();
		}
	};
	const onBlur = () => controller.releaseAll();
	const onVisibilityChange = () => {
		if (document.hidden) controller.releaseAll();
	};

	window.addEventListener('keydown', onKeyDown);
	window.addEventListener('keyup', onKeyUp);
	window.addEventListener('blur', onBlur);
	document.addEventListener('visibilitychange', onVisibilityChange);

	return () => {
		window.removeEventListener('keydown', onKeyDown);
		window.removeEventListener('keyup', onKeyUp);
		window.removeEventListener('blur', onBlur);
		document.removeEventListener('visibilitychange', onVisibilityChange);
	};
}

/**
 * Wire pointer events on the on-screen gamepad to the same controller used by
 * the keyboard.
 *
 * D-pad: handlers live on the `.dpad` container (not per-button) so a press
 * anywhere inside it — including the empty corners and the dead space between
 * buttons — gets routed to the nearest direction by pointer position. Pointer
 * capture lets the finger drag between directions without lifting.
 *
 * Attack: a single per-button handler (no quadrant routing needed).
 *
 * Canvas: while a dialogue overlay is active, any tap on the canvas advances
 * the dialogue. The canvas has no other pointer interaction in normal play.
 *
 * Per master spec § Input → Mobile gotchas: drag-off-the-dpad (pointerleave)
 * MUST release, otherwise a held direction can stick if the player slides off
 * without lifting.
 *
 * @param {InputController} controller
 * @returns {() => void}  teardown for tests
 */
export function installGamepad(controller) {
	/** @type {Array<() => void>} */
	const teardowns = [];

	const dpad = /** @type {HTMLElement | null} */ (document.querySelector('.dpad'));
	if (dpad) teardowns.push(installDpad(dpad, controller));

	const attackBtn = /** @type {HTMLElement | null} */ (
		document.querySelector('[data-action="attack"]')
	);
	if (attackBtn) teardowns.push(installAttackButton(attackBtn, controller));

	const canvas = /** @type {HTMLElement | null} */ (document.getElementById('game'));
	if (canvas) teardowns.push(installCanvasDialogueTap(canvas, controller));

	return () => {
		for (const fn of teardowns) fn();
	};
}

/**
 * D-pad with quadrant-based pointer routing. The whole `.dpad` rect is the
 * hit target; we pick the direction from the pointer's offset relative to the
 * dpad's center (4-way: dominant axis wins, with a small dead zone in the
 * middle). Dragging across the dpad re-evaluates each pointermove so the
 * direction switches without lifting.
 *
 * @param {HTMLElement} dpad
 * @param {InputController} controller
 * @returns {() => void}
 */
function installDpad(dpad, controller) {
	/** @type {Record<Direction, HTMLElement | null>} */
	const buttons = {
		up: dpad.querySelector('[data-direction="up"]'),
		down: dpad.querySelector('[data-direction="down"]'),
		left: dpad.querySelector('[data-direction="left"]'),
		right: dpad.querySelector('[data-direction="right"]'),
	};
	/** @type {Map<number, Direction>} */
	const active = new Map();

	/** @param {Direction | null} dir */
	const setVisualPress = (dir) => {
		for (const key of /** @type {Direction[]} */ (['up', 'down', 'left', 'right'])) {
			const btn = buttons[key];
			if (btn) btn.classList.toggle('pressed', key === dir);
		}
	};
	const refreshVisualFromActive = () => {
		// Show whichever direction was most recently pressed (last entry).
		let last = /** @type {Direction | null} */ (null);
		for (const dir of active.values()) last = dir;
		setVisualPress(last);
	};

	/**
	 * @param {number} clientX
	 * @param {number} clientY
	 * @returns {Direction | null}
	 */
	const dirFromPoint = (clientX, clientY) => {
		const rect = dpad.getBoundingClientRect();
		const dx = clientX - (rect.left + rect.width / 2);
		const dy = clientY - (rect.top + rect.height / 2);
		const minDim = Math.min(rect.width, rect.height);
		// Dead zone in the middle — small (~8% of half-width) so the player
		// has to be *right* on center to get no direction. Otherwise routing
		// is intentionally aggressive so near-misses still register.
		if (Math.hypot(dx, dy) < minDim * 0.08) return null;
		if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
		return dy > 0 ? 'down' : 'up';
	};

	/**
	 * @param {EventTarget | null} target
	 * @returns {Direction | null}
	 */
	const dirFromTarget = (target) => {
		if (!(target instanceof Element)) return null;
		const btn = target.closest('[data-direction]');
		if (!btn) return null;
		const raw = btn.getAttribute('data-direction');
		if (raw === 'up' || raw === 'down' || raw === 'left' || raw === 'right') return raw;
		return null;
	};

	/**
	 * @param {number} pointerId
	 * @param {Direction | null} dir
	 */
	const setActiveDir = (pointerId, dir) => {
		const current = active.get(pointerId) ?? null;
		if (current === dir) return;
		if (current) controller.releaseDirection(current);
		if (dir) {
			controller.pressDirection(dir);
			active.set(pointerId, dir);
		} else {
			active.delete(pointerId);
		}
		refreshVisualFromActive();
	};

	/** @param {PointerEvent} e */
	const onPointerDown = (e) => {
		e.preventDefault();
		try {
			dpad.setPointerCapture(e.pointerId);
		} catch {
			// jsdom and some browsers throw on capture; ignore.
		}
		// Prefer the direct button hit (preserves data-direction semantics for
		// tests that .click() a specific button), then fall back to quadrant
		// routing for taps on the container / empty corners.
		const dir = dirFromTarget(e.target) ?? dirFromPoint(e.clientX, e.clientY);
		if (dir) setActiveDir(e.pointerId, dir);
	};

	/** @param {PointerEvent} e */
	const onPointerMove = (e) => {
		if (!active.has(e.pointerId)) return;
		e.preventDefault();
		const dir = dirFromPoint(e.clientX, e.clientY);
		// In the dead zone (dir === null), keep the last direction held — only
		// switch when the pointer clearly enters a new quadrant. Avoids a brief
		// release-then-re-press flicker when the finger crosses center.
		if (dir) setActiveDir(e.pointerId, dir);
	};

	/** @param {PointerEvent} e */
	const onRelease = (e) => {
		if (!active.has(e.pointerId)) return;
		e.preventDefault();
		setActiveDir(e.pointerId, null);
	};

	/** @param {Event} e */
	const onContextMenu = (e) => e.preventDefault();

	dpad.addEventListener('pointerdown', /** @type {EventListener} */ (onPointerDown));
	dpad.addEventListener('pointermove', /** @type {EventListener} */ (onPointerMove));
	dpad.addEventListener('pointerup', /** @type {EventListener} */ (onRelease));
	dpad.addEventListener('pointercancel', /** @type {EventListener} */ (onRelease));
	dpad.addEventListener('pointerleave', /** @type {EventListener} */ (onRelease));
	dpad.addEventListener('contextmenu', onContextMenu);

	return () => {
		dpad.removeEventListener('pointerdown', /** @type {EventListener} */ (onPointerDown));
		dpad.removeEventListener('pointermove', /** @type {EventListener} */ (onPointerMove));
		dpad.removeEventListener('pointerup', /** @type {EventListener} */ (onRelease));
		dpad.removeEventListener('pointercancel', /** @type {EventListener} */ (onRelease));
		dpad.removeEventListener('pointerleave', /** @type {EventListener} */ (onRelease));
		dpad.removeEventListener('contextmenu', onContextMenu);
	};
}

/**
 * @param {HTMLElement} btn
 * @param {InputController} controller
 * @returns {() => void}
 */
function installAttackButton(btn, controller) {
	/** @param {PointerEvent} e */
	const onPointerDown = (e) => {
		e.preventDefault();
		try {
			btn.setPointerCapture(e.pointerId);
		} catch {
			// ignore
		}
		btn.classList.add('pressed');
		controller.pressAttack();
		// Attack is a one-shot — auto-clear the visual press class.
		setTimeout(() => btn.classList.remove('pressed'), 120);
	};
	/** @param {PointerEvent} e */
	const onRelease = (e) => {
		e.preventDefault();
		btn.classList.remove('pressed');
	};
	/** @param {Event} e */
	const onContextMenu = (e) => e.preventDefault();

	btn.addEventListener('pointerdown', /** @type {EventListener} */ (onPointerDown));
	btn.addEventListener('pointerup', /** @type {EventListener} */ (onRelease));
	btn.addEventListener('pointercancel', /** @type {EventListener} */ (onRelease));
	btn.addEventListener('pointerleave', /** @type {EventListener} */ (onRelease));
	btn.addEventListener('contextmenu', onContextMenu);

	return () => {
		btn.removeEventListener('pointerdown', /** @type {EventListener} */ (onPointerDown));
		btn.removeEventListener('pointerup', /** @type {EventListener} */ (onRelease));
		btn.removeEventListener('pointercancel', /** @type {EventListener} */ (onRelease));
		btn.removeEventListener('pointerleave', /** @type {EventListener} */ (onRelease));
		btn.removeEventListener('contextmenu', onContextMenu);
	};
}

/**
 * Tap-to-advance dialogue from the canvas. `pressDialogueAdvance` is a no-op
 * when no dialogue is active, so we can blindly forward every canvas
 * pointerdown without worrying about interfering with normal gameplay.
 *
 * @param {HTMLElement} canvas
 * @param {InputController} controller
 * @returns {() => void}
 */
function installCanvasDialogueTap(canvas, controller) {
	/** @param {PointerEvent} _e */
	const onPointerDown = (_e) => {
		// `pressDialogueAdvance` is a no-op when no dialogue is active, so we
		// can blindly forward every pointerdown. No preventDefault — the
		// canvas has no other pointer interaction in normal play, but we
		// don't want to suppress focus / click side effects we might add
		// later.
		controller.pressDialogueAdvance();
	};
	canvas.addEventListener('pointerdown', /** @type {EventListener} */ (onPointerDown));
	return () => {
		canvas.removeEventListener('pointerdown', /** @type {EventListener} */ (onPointerDown));
	};
}
