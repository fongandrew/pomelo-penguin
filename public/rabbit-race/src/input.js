/**
 * Input wiring: hold-to-charge hop buttons (slide off to cancel), drag-to-aim
 * on the bunny, canvas taps on bushes / the dropped carrot / the holder, the
 * Take button, and keyboard (←/→ or A/D to charge, Space/E/↓ for the action).
 * Returns a teardown. Which pointer owns the gesture stays closure-local;
 * everything the renderer needs (the charge) lives on the player's runner.
 */

import { AIM_MAX_DRAG, AIM_MIN_DRAG, BUNNY_H } from './constants.js';
import { groundAt } from './course.js';
import {
	canJump,
	doPickUp,
	doSearch,
	doTake,
	endCharge,
	player,
	playerAction,
	startCharge,
} from './game.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */

/**
 * @typedef {object} InputDeps
 * @property {State} state
 * @property {Effects} effects
 * @property {HTMLCanvasElement} canvas
 * @property {HTMLElement | null} jleft
 * @property {HTMLElement | null} jright
 * @property {HTMLElement | null} takeBtn
 * @property {HTMLElement | null} helpBtn
 * @property {HTMLElement | null} helpCloseBtn
 * @property {HTMLElement | null} hint
 */

/**
 * Client → world coordinates through the camera.
 *
 * @param {State} state
 * @param {HTMLCanvasElement} canvas
 * @param {number} cx
 * @param {number} cy
 */
export function toWorld(state, canvas, cx, cy) {
	const r = canvas.getBoundingClientRect();
	return {
		x: ((cx - r.left) / r.width) * state.view.w + state.cam.x,
		y: ((cy - r.top) / r.height) * state.view.h + state.cam.y,
	};
}

/**
 * What a canvas tap at world (x, y) lands on, most specific first.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {{ kind: 'take' } | { kind: 'pickup' } | { kind: 'search', spot: number } | null}
 */
export function tapTarget(state, x, y) {
	const c = state.contest.carrot;
	if (c.at === 'held' && c.holder !== 0) {
		const h = state.runners[c.holder];
		if (h && Math.abs(x - h.x) < 40 && y > h.y - 120 && y < h.y + 10) return { kind: 'take' };
	}
	if (c.at === 'ground') {
		const gy = groundAt(state.course, c.x);
		if (Math.abs(x - c.x) < 34 && y > gy - 60 && y < gy + 14) return { kind: 'pickup' };
	}
	const spots = state.course.spots;
	for (let i = 0; i < spots.length; i++) {
		const s = /** @type {import('./course.js').Spot} */ (spots[i]);
		// An open spot only exists while its carrot is still lying there.
		if (s.kind === 'open' && (c.at !== 'hidden' || i !== state.course.carrotSpot)) continue;
		const hw = s.kind === 'tree' ? 50 : 44;
		const top = s.kind === 'tree' ? s.h + 20 : 64;
		if (Math.abs(x - s.x) < hw && y > s.y - top && y < s.y + 14) {
			return { kind: 'search', spot: i };
		}
	}
	return null;
}

/**
 * @param {InputDeps} deps
 * @returns {() => void} Teardown.
 */
export function attachInput(deps) {
	const { state, effects, canvas } = deps;

	/** @type {number | null} */
	let pid = null;
	/** @type {'charge' | 'aim' | null} */
	let act = null;
	/** @type {HTMLElement | null} */
	let chargeBtn = null;
	let aimStartX = 0;
	/**
	 * What's behind the bunny when an aim starts on top of something tappable.
	 * Tapping the bunny itself does nothing, so a press that never turns into
	 * a drag is passed through to this instead.
	 *
	 * @type {ReturnType<typeof tapTarget>}
	 */
	let tapThrough = null;
	/** @type {number | null} */
	let keyDir = null;

	function release() {
		const through = act === 'aim' && player(state).charge?.cancel ? tapThrough : null;
		pid = null;
		act = null;
		chargeBtn = null;
		tapThrough = null;
		endCharge(state, player(state), effects);
		if (through) tap(through);
	}

	/**
	 * Act on a canvas tap target.
	 *
	 * @param {NonNullable<ReturnType<typeof tapTarget>>} hit
	 */
	function tap(hit) {
		if (hit.kind === 'take') doTake(state, effects);
		else if (hit.kind === 'pickup') {
			if (!doPickUp(state, effects)) effects.toast('Hop closer to grab it!', 1200);
		} else doSearch(state, effects, hit.spot);
	}

	/**
	 * @param {number} dir
	 * @param {HTMLElement} btn
	 * @param {PointerEvent} e
	 */
	function jumpDown(dir, btn, e) {
		e.preventDefault();
		effects.unlockAudio();
		try {
			/** @type {Element} */ (e.target).releasePointerCapture(e.pointerId);
		} catch {
			/* fine — capture wasn't set */
		}
		if (pid !== null || !startCharge(state, player(state), dir)) return;
		pid = e.pointerId;
		act = 'charge';
		chargeBtn = btn;
	}

	/** @param {PointerEvent} e */
	function canvasDown(e) {
		effects.unlockAudio();
		if (state.mode !== 'race' || pid !== null) return;
		e.preventDefault();
		const w = toWorld(state, canvas, e.clientX, e.clientY);
		const me = player(state);
		const hit = tapTarget(state, w.x, w.y);
		// A dropped carrot under (or behind) the bunny still answers a tap —
		// picking it up beats starting a drag-to-aim.
		if (hit?.kind === 'pickup' && doPickUp(state, effects)) return;
		// Grabbing the bunny starts a drag-to-aim hop: pull toward where you want
		// to go, farther = bigger. Tiny drags cancel — and if there's a bush (or
		// the carrot holder) behind the bunny, a press that never became a drag
		// counts as a tap on that instead.
		if (canJump(state, me) && Math.hypot(w.x - me.x, w.y - (me.y - BUNNY_H / 2)) < 42) {
			if (!startCharge(state, me, me.facing) || !me.charge) return;
			me.charge.aim = true;
			me.charge.cancel = true;
			pid = e.pointerId;
			act = 'aim';
			aimStartX = w.x;
			tapThrough = hit;
			return;
		}
		if (hit) tap(hit);
	}

	/** @param {PointerEvent} e */
	function pointerMove(e) {
		if (e.pointerId !== pid) return;
		const c = player(state).charge;
		if (!c) return;
		if (act === 'charge' && chargeBtn) {
			// Keep charging only while the finger stays near the button.
			const r = chargeBtn.getBoundingClientRect();
			const pad = 24;
			c.cancel =
				e.clientX < r.left - pad ||
				e.clientX > r.right + pad ||
				e.clientY < r.top - pad ||
				e.clientY > r.bottom + pad;
		} else if (act === 'aim') {
			const w = toWorld(state, canvas, e.clientX, e.clientY);
			const dx = w.x - aimStartX;
			c.dir = dx < 0 ? -1 : 1;
			player(state).facing = c.dir;
			c.c = Math.max(
				0,
				Math.min(1, (Math.abs(dx) - AIM_MIN_DRAG) / (AIM_MAX_DRAG - AIM_MIN_DRAG)),
			);
			c.cancel = Math.abs(dx) < AIM_MIN_DRAG;
		}
	}

	/** @param {PointerEvent} e */
	function pointerUp(e) {
		if (e.pointerId !== pid) return;
		release();
	}

	/** @param {KeyboardEvent} e */
	function keyDown(e) {
		if (e.repeat) {
			if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
			return;
		}
		const dir =
			e.key === 'ArrowLeft' || e.key === 'a'
				? -1
				: e.key === 'ArrowRight' || e.key === 'd'
					? 1
					: 0;
		if (dir) {
			e.preventDefault();
			effects.unlockAudio();
			if (pid === null && keyDir === null && startCharge(state, player(state), dir)) {
				keyDir = dir;
			}
			return;
		}
		if (e.key === ' ' || e.key === 'e' || e.key === 'ArrowDown') {
			e.preventDefault();
			effects.unlockAudio();
			playerAction(state, effects);
		}
	}

	/** @param {KeyboardEvent} e */
	function keyUp(e) {
		const dir =
			e.key === 'ArrowLeft' || e.key === 'a'
				? -1
				: e.key === 'ArrowRight' || e.key === 'd'
					? 1
					: 0;
		if (!dir || keyDir !== dir) return;
		keyDir = null;
		endCharge(state, player(state), effects);
	}

	const jl = deps.jleft;
	const jr = deps.jright;
	/** @param {PointerEvent} e */
	const jlDown = (e) => jl && jumpDown(-1, jl, e);
	/** @param {PointerEvent} e */
	const jrDown = (e) => jr && jumpDown(1, jr, e);
	/** @param {Event} e */
	const onTake = (e) => {
		e.preventDefault();
		effects.unlockAudio();
		doTake(state, effects);
	};
	const onHelp = () => {
		effects.hideHint();
		effects.toggleHelp();
	};
	const onHelpClose = () => effects.hideHelp();
	const onHintTap = () => effects.hideHint();

	canvas.addEventListener('pointerdown', canvasDown);
	window.addEventListener('pointermove', pointerMove, { passive: false });
	window.addEventListener('pointerup', pointerUp);
	window.addEventListener('pointercancel', pointerUp);
	window.addEventListener('keydown', keyDown);
	window.addEventListener('keyup', keyUp);
	jl?.addEventListener('pointerdown', /** @type {EventListener} */ (jlDown));
	jr?.addEventListener('pointerdown', /** @type {EventListener} */ (jrDown));
	deps.takeBtn?.addEventListener('pointerdown', onTake);
	deps.helpBtn?.addEventListener('click', onHelp);
	deps.helpCloseBtn?.addEventListener('click', onHelpClose);
	deps.hint?.addEventListener('click', onHintTap);

	return () => {
		canvas.removeEventListener('pointerdown', canvasDown);
		window.removeEventListener('pointermove', pointerMove);
		window.removeEventListener('pointerup', pointerUp);
		window.removeEventListener('pointercancel', pointerUp);
		window.removeEventListener('keydown', keyDown);
		window.removeEventListener('keyup', keyUp);
		jl?.removeEventListener('pointerdown', /** @type {EventListener} */ (jlDown));
		jr?.removeEventListener('pointerdown', /** @type {EventListener} */ (jrDown));
		deps.takeBtn?.removeEventListener('pointerdown', onTake);
		deps.helpBtn?.removeEventListener('click', onHelp);
		deps.helpCloseBtn?.removeEventListener('click', onHelpClose);
		deps.hint?.removeEventListener('click', onHintTap);
	};
}
