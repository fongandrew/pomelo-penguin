/**
 * Cross-platform input (spec §8). Everything routes through the abstract
 * action map on `state.input` ({ steer, jumpHeld }) plus the edge-triggered
 * mutators (tuck toggle, pause, start) — gameplay code never reads raw keys
 * or touches.
 *
 *   Desktop: ←→/A,D steer · Space hold/release = charged jump ·
 *            Shift or X = tuck/untuck · Esc/P = pause
 *   Touch:   lower-left drag = virtual stick · right-thumb buttons for
 *            tuck and hold-to-jump · top corner pause
 *
 * Touch controls appear when a coarse pointer is detected or on first touch,
 * and hide again as soon as a physical keyboard is used (iPad rule, §8).
 */

import { pauseRun, quitToTitle, resumeRun, startRun, toggleTuck } from './state.js';

/** @typedef {import('./state.js').State} State */

/** Drag distance (px) from the stick anchor that maps to full steer. */
export const STICK_RANGE = 44;

/**
 * Virtual-stick math: horizontal drag from the anchor → steer axis.
 *
 * @param {number} dx
 * @returns {number}
 */
export function stickAxis(dx) {
	return Math.min(1, Math.max(-1, dx / STICK_RANGE));
}

/**
 * @typedef {object} InputDeps
 * @property {State} state
 * @property {import('./hud.js').UIElements} els
 * @property {import('./audio.js').Audio} audio
 */

/**
 * Wire keyboard, buttons and touch to the action map. Returns a teardown.
 *
 * @param {InputDeps} deps
 * @returns {() => void}
 */
export function attachInput({ state, els, audio }) {
	let leftHeld = false;
	let rightHeld = false;
	/** @type {number | null} */
	let stickPointer = null;
	let stickAnchorX = 0;

	function syncKeySteer() {
		state.input.steer = (rightHeld ? 1 : 0) - (leftHeld ? 1 : 0);
	}

	function begin() {
		audio.unlock();
		startRun(state);
	}

	function togglePause() {
		if (state.phase === 'playing') pauseRun(state);
		else if (state.phase === 'paused') resumeRun(state);
	}

	/** @param {boolean} on */
	function setTouchMode(on) {
		document.body.classList.toggle('touch-mode', on);
	}

	/** @param {KeyboardEvent} ev */
	function onKeyDown(ev) {
		setTouchMode(false);
		switch (ev.code) {
			case 'ArrowLeft':
			case 'KeyA':
				leftHeld = true;
				syncKeySteer();
				ev.preventDefault();
				break;
			case 'ArrowRight':
			case 'KeyD':
				rightHeld = true;
				syncKeySteer();
				ev.preventDefault();
				break;
			case 'Space':
				ev.preventDefault();
				if (state.phase === 'title' || state.phase === 'finished') begin();
				else state.input.jumpHeld = true;
				break;
			case 'ShiftLeft':
			case 'ShiftRight':
			case 'KeyX':
				if (!ev.repeat) toggleTuck(state);
				break;
			case 'Escape':
			case 'KeyP':
				togglePause();
				break;
			case 'Enter':
				if (state.phase === 'title' || state.phase === 'finished') begin();
				break;
		}
	}

	/** @param {KeyboardEvent} ev */
	function onKeyUp(ev) {
		switch (ev.code) {
			case 'ArrowLeft':
			case 'KeyA':
				leftHeld = false;
				syncKeySteer();
				break;
			case 'ArrowRight':
			case 'KeyD':
				rightHeld = false;
				syncKeySteer();
				break;
			case 'Space':
				state.input.jumpHeld = false;
				break;
		}
	}

	// --- Virtual stick (left thumb) -------------------------------------
	/** @param {PointerEvent} ev */
	function onStickDown(ev) {
		if (stickPointer !== null) return;
		stickPointer = ev.pointerId;
		stickAnchorX = ev.clientX;
		els.stickZone?.setPointerCapture(ev.pointerId);
		positionStick(ev.clientX, ev.clientY, 0);
		els.stickBase?.classList.add('active');
		ev.preventDefault();
	}

	/** @param {PointerEvent} ev */
	function onStickMove(ev) {
		if (ev.pointerId !== stickPointer) return;
		const axis = stickAxis(ev.clientX - stickAnchorX);
		state.input.steer = axis;
		positionStick(stickAnchorX, ev.clientY, axis);
	}

	/** @param {PointerEvent} ev */
	function onStickUp(ev) {
		if (ev.pointerId !== stickPointer) return;
		stickPointer = null;
		state.input.steer = 0;
		els.stickBase?.classList.remove('active');
	}

	/**
	 * Float the stick visuals to the touch point; the nub shows the axis.
	 *
	 * @param {number} cx
	 * @param {number} cy
	 * @param {number} axis
	 */
	function positionStick(cx, cy, axis) {
		const zone = els.stickZone;
		const base = els.stickBase;
		const nub = els.stickNub;
		if (!zone || !base || !nub) return;
		const rect = zone.getBoundingClientRect();
		base.style.left = `${cx - rect.left}px`;
		base.style.top = `${cy - rect.top}px`;
		nub.style.transform = `translate(${axis * STICK_RANGE * 0.6}px, 0)`;
	}

	// --- Right-thumb buttons ---------------------------------------------
	/** @param {PointerEvent} ev */
	function onJumpDown(ev) {
		state.input.jumpHeld = true;
		ev.preventDefault();
	}

	function onJumpUp() {
		state.input.jumpHeld = false;
	}

	/** @param {PointerEvent} ev */
	function onTuck(ev) {
		toggleTuck(state);
		ev.preventDefault();
	}

	/** @param {PointerEvent} ev */
	function onAnyPointerDown(ev) {
		if (ev.pointerType === 'touch') setTouchMode(true);
	}

	function onTitleTap() {
		if (state.phase === 'title') begin();
	}

	window.addEventListener('keydown', onKeyDown);
	window.addEventListener('keyup', onKeyUp);
	window.addEventListener('pointerdown', onAnyPointerDown);

	els.stickZone?.addEventListener('pointerdown', onStickDown);
	els.stickZone?.addEventListener('pointermove', onStickMove);
	els.stickZone?.addEventListener('pointerup', onStickUp);
	els.stickZone?.addEventListener('pointercancel', onStickUp);
	els.jumpBtn?.addEventListener('pointerdown', onJumpDown);
	els.jumpBtn?.addEventListener('pointerup', onJumpUp);
	els.jumpBtn?.addEventListener('pointercancel', onJumpUp);
	els.jumpBtn?.addEventListener('pointerleave', onJumpUp);
	els.tuckBtn?.addEventListener('pointerdown', onTuck);
	els.title?.addEventListener('click', onTitleTap);
	els.pauseBtn?.addEventListener('click', togglePause);
	els.resumeBtn?.addEventListener('click', () => resumeRun(state));
	els.restartBtn?.addEventListener('click', () => begin());
	els.quitBtn?.addEventListener('click', () => quitToTitle(state));
	els.retryBtn?.addEventListener('click', () => begin());
	els.menuBtn?.addEventListener('click', () => quitToTitle(state));
	els.muteBtn?.addEventListener('click', () => {
		const muted = !audio.getMuted();
		audio.setMuted(muted);
		if (els.muteBtn) els.muteBtn.textContent = muted ? '🔇' : '🔊';
	});

	if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) {
		setTouchMode(true);
	}

	return () => {
		window.removeEventListener('keydown', onKeyDown);
		window.removeEventListener('keyup', onKeyUp);
		window.removeEventListener('pointerdown', onAnyPointerDown);
		els.stickZone?.removeEventListener('pointerdown', onStickDown);
		els.stickZone?.removeEventListener('pointermove', onStickMove);
		els.stickZone?.removeEventListener('pointerup', onStickUp);
		els.stickZone?.removeEventListener('pointercancel', onStickUp);
		els.jumpBtn?.removeEventListener('pointerdown', onJumpDown);
		els.jumpBtn?.removeEventListener('pointerup', onJumpUp);
		els.jumpBtn?.removeEventListener('pointercancel', onJumpUp);
		els.jumpBtn?.removeEventListener('pointerleave', onJumpUp);
		els.tuckBtn?.removeEventListener('pointerdown', onTuck);
	};
}
