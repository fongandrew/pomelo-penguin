/**
 * Input wiring: the POC's unified pointer state machine (tray drag-out, item
 * drag, camera pan, pinch zoom, wheel zoom, hold-to-charge jump buttons) plus
 * keyboard charge (←/→ or A/D) for desktops. Returns a teardown. Transient
 * pointer bookkeeping (which pointer owns the gesture) stays closure-local;
 * anything the renderer or game logic needs (charging, drag, pan, cam) lives
 * on the state.
 */

import { AIM_MAX_DRAG, AIM_MIN_DRAG, WATER_Y, ZOOM_MAX, ZOOM_MIN } from './constants.js';
import {
	clampCamX,
	clampCamY,
	endCharge,
	grounded,
	restartLevel,
	selectLevel,
	startCharge,
} from './game.js';
import { spawnItem } from './items.js';
import { matter } from './matter.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */
/** @typedef {import('./matter.js').GameBody} GameBody */
/** @typedef {import('./items.js').ItemKind} ItemKind */

/**
 * @typedef {object} InputDeps
 * @property {State} state
 * @property {Effects} effects
 * @property {HTMLCanvasElement} canvas
 * @property {HTMLElement | null} jleft
 * @property {HTMLElement | null} jright
 * @property {HTMLElement | null} restartBtn
 * @property {HTMLElement | null} mapBtn
 * @property {HTMLElement | null} helpBtn
 * @property {HTMLElement | null} helpCloseBtn
 * @property {HTMLElement | null} hint
 * @property {HTMLElement | null} returnZone Bottom bar — dropping an item on it puts it back.
 * @property {HTMLElement | null} nextBtn
 * @property {HTMLElement | null} againBtn
 * @property {HTMLElement | null} oceansBtn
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
	const { cam } = state;
	return {
		x: ((cx - r.left) / r.width) * (state.view.w / cam.z) + cam.x,
		y: ((cy - r.top) / r.height) * (state.view.h / cam.z) + cam.y,
	};
}

/**
 * @param {State} state
 * @param {number} wx
 * @param {number} wy
 * @returns {GameBody | null}
 */
function itemAt(state, wx, wy) {
	const { Bounds, Composite } = matter();
	if (!state.engine) return null;
	for (const body of Composite.allBodies(state.engine.world)) {
		const b = /** @type {GameBody} */ (body);
		if (b.gItem && Bounds.contains(b.bounds, { x: wx, y: wy })) return b;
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
	/** @type {'tray' | 'charge' | 'aim' | 'item' | 'pan' | 'pinch' | null} */
	let act = null;
	/** @type {ItemKind | null} */
	let trayKind = null;
	/** @type {{ x: number, y: number } | null} */
	let trayStart = null;
	let trayMoved = 0;
	/** @type {Map<number, { x: number, y: number }>} */
	const cptrs = new Map();
	/** @type {{ d: number, z: number, wx: number, wy: number } | null} */
	let pinch = null;
	/** @type {number | null} */
	let keyDir = null;

	/**
	 * @param {number} cx
	 * @param {number} cy
	 */
	function inCanvas(cx, cy) {
		const r = canvas.getBoundingClientRect();
		return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
	}

	/**
	 * Where a dragged item goes back in the backpack: off the canvas entirely,
	 * or onto the controls floating over the water at the bottom.
	 *
	 * @param {number} cx
	 * @param {number} cy
	 */
	function inReturnZone(cx, cy) {
		if (!inCanvas(cx, cy)) return true;
		const bar = deps.returnZone;
		if (!bar) return false;
		const r = bar.getBoundingClientRect();
		return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
	}

	function releaseChargeVisual() {
		if (state.charging && state.charging.btn) {
			effects.setChargeFill(state.charging.btn, 0, false);
		}
	}

	/**
	 * @param {ItemKind} kind
	 * @param {PointerEvent} e
	 */
	function trayDown(kind, e) {
		effects.unlockAudio();
		if (pid !== null || state.mode !== 'play' || (state.inv[kind] ?? 0) <= 0) return;
		pid = e.pointerId;
		act = 'tray';
		trayKind = kind;
		trayStart = { x: e.clientX, y: e.clientY };
		trayMoved = 0;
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
		if (pid !== null || state.mode !== 'play' || !grounded(state)) return;
		pid = e.pointerId;
		act = 'charge';
		startCharge(state, dir, btn, performance.now());
	}

	/**
	 * Keep charging only while the pointer stays near the button — sliding away
	 * cancels the jump (kid-friendly undo).
	 *
	 * @param {number} cx
	 * @param {number} cy
	 */
	function chargeCancel(cx, cy) {
		const c = state.charging;
		if (!c || !c.btn) return;
		const r = c.btn.getBoundingClientRect();
		const pad = 24;
		c.cancel =
			cx < r.left - pad || cx > r.right + pad || cy < r.top - pad || cy > r.bottom + pad;
	}

	/** @param {PointerEvent} e */
	function canvasDown(e) {
		if (state.mode !== 'play') return;
		e.preventDefault();
		effects.unlockAudio();
		cptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (cptrs.size >= 2) {
			startPinch();
			return;
		}
		if (pid !== null) return;
		pid = e.pointerId;
		const w = toWorld(state, canvas, e.clientX, e.clientY);
		// Grabbing the hamster starts a drag-to-aim jump: pull toward where you
		// want to hop, farther = stronger (up to the max). Tiny drags cancel.
		const ham = state.ham;
		if (
			ham &&
			grounded(state) &&
			!state.charging &&
			Math.hypot(w.x - ham.position.x, w.y - ham.position.y) < 34
		) {
			act = 'aim';
			state.charging = {
				dir: 1,
				btn: null,
				start: performance.now(),
				c: 0,
				cancel: true,
				aim: true,
			};
			return;
		}
		const it = itemAt(state, w.x, w.y);
		if (it) {
			act = 'item';
			state.drag = {
				b: it,
				dx: w.x - it.position.x,
				dy: w.y - it.position.y,
				tx: it.position.x,
				ty: it.position.y,
				sx: e.clientX,
				sy: e.clientY,
				moved: false,
				offscreen: false,
			};
		} else {
			act = 'pan';
			state.pan = { lastX: e.clientX, lastY: e.clientY };
			state.cam.follow = false;
		}
	}

	/**
	 * @param {{ x: number, y: number }} a
	 * @param {{ x: number, y: number }} b
	 */
	const pinDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

	function startPinch() {
		const { Body } = matter();
		if (act === 'item' && state.drag) {
			Body.setVelocity(state.drag.b, { x: 0, y: 0 });
			Body.setAngularVelocity(state.drag.b, 0);
			state.drag = null;
		}
		if (act === 'charge' || act === 'aim') {
			releaseChargeVisual();
			state.charging = null;
		}
		pid = null;
		act = 'pinch';
		state.pan = null;
		state.cam.follow = false;
		const p = [...cptrs.values()];
		const a = /** @type {{ x: number, y: number }} */ (p[0]);
		const b = /** @type {{ x: number, y: number }} */ (p[1]);
		const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
		const wm = toWorld(state, canvas, m.x, m.y);
		pinch = { d: pinDist(a, b), z: state.cam.z, wx: wm.x, wy: wm.y };
	}

	function updatePinch() {
		if (!pinch) return;
		const p = [...cptrs.values()];
		if (p.length < 2) return;
		const a = /** @type {{ x: number, y: number }} */ (p[0]);
		const b = /** @type {{ x: number, y: number }} */ (p[1]);
		const r = canvas.getBoundingClientRect();
		const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
		const z = pinch.z * (pinDist(a, b) / pinch.d);
		const cam = state.cam;
		cam.z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
		cam.x = clampCamX(state, pinch.wx - ((m.x - r.left) / r.width) * (state.view.w / cam.z));
		cam.y = clampCamY(state, pinch.wy - ((m.y - r.top) / r.height) * (state.view.h / cam.z));
	}

	/** @param {PointerEvent} e */
	function pointerMove(e) {
		if (cptrs.has(e.pointerId)) cptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (act === 'pinch') {
			e.preventDefault();
			updatePinch();
			return;
		}
		if (e.pointerId !== pid) return;
		if (act === 'charge') {
			e.preventDefault();
			chargeCancel(e.clientX, e.clientY);
			return;
		}
		if (act === 'aim') {
			e.preventDefault();
			const c = state.charging;
			const ham = state.ham;
			if (!c || !ham) return;
			const w = toWorld(state, canvas, e.clientX, e.clientY);
			const dx = w.x - ham.position.x;
			c.dir = dx >= 0 ? 1 : -1;
			c.cancel = Math.abs(dx) < AIM_MIN_DRAG;
			c.c = Math.max(
				0,
				Math.min(1, (Math.abs(dx) - AIM_MIN_DRAG) / (AIM_MAX_DRAG - AIM_MIN_DRAG)),
			);
			return;
		}
		if (act === 'tray') {
			if (!trayStart || !trayKind) return;
			const dx = e.clientX - trayStart.x;
			const dy = e.clientY - trayStart.y;
			trayMoved = Math.max(trayMoved, Math.hypot(dx, dy));
			// Dragged up onto the water → spawn and keep dragging.
			if (dy < -12 && Math.abs(dy) > Math.abs(dx) && inCanvas(e.clientX, e.clientY)) {
				e.preventDefault();
				const kind = trayKind;
				const w = toWorld(state, canvas, e.clientX, e.clientY);
				if (state.engine) {
					const b = spawnItem(state.engine.world, kind, w.x, Math.min(w.y, WATER_Y - 30));
					state.inv[kind] = (state.inv[kind] ?? 0) - 1;
					effects.updateTray(state);
					act = 'item';
					state.drag = {
						b,
						dx: 0,
						dy: 0,
						tx: b.position.x,
						ty: b.position.y,
						sx: e.clientX,
						sy: e.clientY,
						moved: true,
						offscreen: false,
					};
				}
			}
			return; // else: let the tray scroll natively
		}
		if (act === 'item' && state.drag) {
			e.preventDefault();
			const d = state.drag;
			const w = toWorld(state, canvas, e.clientX, e.clientY);
			d.tx = w.x - d.dx;
			d.ty = w.y - d.dy;
			d.offscreen = inReturnZone(e.clientX, e.clientY);
			if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6) d.moved = true;
			return;
		}
		if (act === 'pan' && state.pan) {
			e.preventDefault();
			const r = canvas.getBoundingClientRect();
			const cam = state.cam;
			const dx = ((e.clientX - state.pan.lastX) / r.width) * (state.view.w / cam.z);
			const dy = ((e.clientY - state.pan.lastY) / r.height) * (state.view.h / cam.z);
			cam.x = clampCamX(state, cam.x - dx);
			cam.y = clampCamY(state, cam.y - dy);
			state.pan.lastX = e.clientX;
			state.pan.lastY = e.clientY;
		}
	}

	/** @param {PointerEvent} e */
	function pointerUp(e) {
		const { Body, Composite } = matter();
		if (cptrs.has(e.pointerId)) cptrs.delete(e.pointerId);
		if (act === 'pinch') {
			if (cptrs.size < 2) {
				pinch = null;
				const first = [...cptrs.entries()][0];
				if (first) {
					// Keep panning with the finger still down.
					pid = first[0];
					act = 'pan';
					state.pan = { lastX: first[1].x, lastY: first[1].y };
				} else {
					pid = null;
					act = null;
				}
			}
			return;
		}
		if (e.pointerId !== pid) return;
		if (act === 'charge' || act === 'aim') {
			endCharge(state, effects);
		} else if (act === 'tray') {
			// A tap (no drag) drops the item at the center of the view, always
			// clear of the water so a tall (portrait) view can't dunk it.
			if (trayMoved < 8 && trayKind && (state.inv[trayKind] ?? 0) > 0 && state.engine) {
				const cam = state.cam;
				spawnItem(
					state.engine.world,
					trayKind,
					cam.x + (state.view.w / cam.z) * 0.5,
					Math.min(cam.y + (state.view.h / cam.z) * 0.32, WATER_Y - 70),
				);
				state.inv[trayKind] = (state.inv[trayKind] ?? 0) - 1;
				effects.updateTray(state);
			}
		} else if (act === 'item' && state.drag) {
			const d = state.drag;
			if (d.offscreen && state.engine && d.b.gKind) {
				// Dragged off-screen / down to the backpack = take it back.
				Composite.remove(state.engine.world, d.b);
				state.inv[d.b.gKind] = (state.inv[d.b.gKind] ?? 0) + 1;
				effects.updateTray(state);
			} else {
				Body.setVelocity(d.b, { x: 0, y: 0 });
				Body.setAngularVelocity(d.b, 0);
			}
			state.drag = null;
		}
		pid = null;
		act = null;
		state.pan = null;
		trayKind = null;
	}

	/**
	 * Wheel/trackpad: plain scrolling pans the world sideways (vertical wheel
	 * maps to horizontal — the world is a strip); ctrl+wheel (what trackpads
	 * send for pinch, and the standard zoom modifier) zooms at the cursor.
	 *
	 * @param {WheelEvent} e
	 */
	function wheel(e) {
		if (state.mode !== 'play') return;
		e.preventDefault();
		const cam = state.cam;
		if (e.ctrlKey) {
			const r = canvas.getBoundingClientRect();
			const w = toWorld(state, canvas, e.clientX, e.clientY);
			const z = cam.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12);
			cam.z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
			cam.follow = false;
			cam.x = clampCamX(
				state,
				w.x - ((e.clientX - r.left) / r.width) * (state.view.w / cam.z),
			);
			cam.y = clampCamY(
				state,
				w.y - ((e.clientY - r.top) / r.height) * (state.view.h / cam.z),
			);
			return;
		}
		const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
		cam.follow = false;
		cam.x = clampCamX(state, cam.x + d / cam.z);
		if (cam.z > 1.02 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			cam.y = clampCamY(state, cam.y + e.deltaY / cam.z);
		}
	}

	/** @param {KeyboardEvent} e */
	function keyDown(e) {
		if (state.mode !== 'play' || e.repeat) return;
		const dir =
			e.key === 'ArrowLeft' || e.key === 'a'
				? -1
				: e.key === 'ArrowRight' || e.key === 'd'
					? 1
					: 0;
		if (!dir || keyDir !== null || !grounded(state) || state.charging) return;
		effects.unlockAudio();
		keyDir = dir;
		const btn = dir < 0 ? deps.jleft : deps.jright;
		startCharge(state, dir, btn, performance.now());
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
		endCharge(state, effects);
	}

	/** @param {PointerEvent} e */
	function lostCapture(e) {
		if (e.pointerId === pid) pointerUp(e);
	}

	effects.setTrayHandler(trayDown);
	const jl = deps.jleft;
	const jr = deps.jright;
	/** @param {PointerEvent} e */
	const jlDown = (e) => jl && jumpDown(-1, jl, e);
	/** @param {PointerEvent} e */
	const jrDown = (e) => jr && jumpDown(1, jr, e);
	const onRestart = () => restartLevel(state, effects);
	const onMap = () => {
		state.mode = 'select';
		effects.showLevelSelect((i) => selectLevel(state, effects, i));
	};
	const onNext = () => selectLevel(state, effects, state.levelIndex + 1);
	const onHelp = () => {
		effects.hideHint();
		effects.toggleHelp();
	};
	const onHelpClose = () => effects.hideHelp();
	const onHintTap = () => effects.hideHint();
	const onAgain = () => restartLevel(state, effects);

	canvas.addEventListener('pointerdown', canvasDown);
	canvas.addEventListener('wheel', wheel, { passive: false });
	window.addEventListener('pointermove', pointerMove, { passive: false });
	window.addEventListener('pointerup', pointerUp);
	window.addEventListener('pointercancel', pointerUp);
	window.addEventListener('lostpointercapture', lostCapture);
	window.addEventListener('keydown', keyDown);
	window.addEventListener('keyup', keyUp);
	jl?.addEventListener('pointerdown', /** @type {EventListener} */ (jlDown));
	jr?.addEventListener('pointerdown', /** @type {EventListener} */ (jrDown));
	deps.restartBtn?.addEventListener('click', onRestart);
	deps.mapBtn?.addEventListener('click', onMap);
	deps.nextBtn?.addEventListener('click', onNext);
	deps.againBtn?.addEventListener('click', onAgain);
	deps.oceansBtn?.addEventListener('click', onMap);
	deps.helpBtn?.addEventListener('click', onHelp);
	deps.helpCloseBtn?.addEventListener('click', onHelpClose);
	deps.hint?.addEventListener('click', onHintTap);

	return () => {
		canvas.removeEventListener('pointerdown', canvasDown);
		canvas.removeEventListener('wheel', wheel);
		window.removeEventListener('pointermove', pointerMove);
		window.removeEventListener('pointerup', pointerUp);
		window.removeEventListener('pointercancel', pointerUp);
		window.removeEventListener('lostpointercapture', lostCapture);
		window.removeEventListener('keydown', keyDown);
		window.removeEventListener('keyup', keyUp);
		jl?.removeEventListener('pointerdown', /** @type {EventListener} */ (jlDown));
		jr?.removeEventListener('pointerdown', /** @type {EventListener} */ (jrDown));
		deps.restartBtn?.removeEventListener('click', onRestart);
		deps.mapBtn?.removeEventListener('click', onMap);
		deps.nextBtn?.removeEventListener('click', onNext);
		deps.againBtn?.removeEventListener('click', onAgain);
		deps.oceansBtn?.removeEventListener('click', onMap);
		deps.helpBtn?.removeEventListener('click', onHelp);
		deps.helpCloseBtn?.removeEventListener('click', onHelpClose);
		deps.hint?.removeEventListener('click', onHintTap);
	};
}
