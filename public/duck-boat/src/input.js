/**
 * Event wiring: the relative "virtual stick" on the game canvas, WASD/arrow
 * keys, the intro tap, overlay buttons, and the expanded map's pinch/pan/tap
 * gestures. `attachInput` returns a teardown that removes every listener.
 */

import { SIZES } from './constants.js';
import { begin, newShift } from './game.js';
import { clampMapPan, mapTap } from './map.js';
import { closeMap, syncSizeButtons, toggleMap } from './ui.js';
import { clamp } from './util.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./audio.js').Audio} Audio */

/**
 * @param {State} state
 * @param {Audio} audio
 * @returns {() => void} Teardown.
 */
export function attachInput(state, audio) {
	const els = state.els;
	const duck = state.duck;
	/** @type {Array<() => void>} */
	const cleanups = [];

	/**
	 * addEventListener + auto-cleanup.
	 *
	 * @param {EventTarget} target
	 * @param {string} type
	 * @param {(ev: any) => void} fn
	 */
	const on = (target, type, fn) => {
		target.addEventListener(type, fn);
		cleanups.push(() => target.removeEventListener(type, fn));
	};

	/* Relative "virtual stick" steering: the spot where the finger lands
	   becomes the anchor, and the duck heads in the direction you drag FROM
	   that anchor. This lets a thumb rest low on the screen and steer with
	   small movements, instead of having to reach toward the screen edge you
	   want to go. */
	on(els.game, 'pointerdown', (/** @type {PointerEvent} */ ev) => {
		els.game.setPointerCapture(ev.pointerId);
		duck.paddling = true;
		duck.anchorX = ev.clientX;
		duck.anchorY = ev.clientY;
		duck.tx = ev.clientX;
		duck.ty = ev.clientY;
	});
	on(els.game, 'pointermove', (/** @type {PointerEvent} */ ev) => {
		if (duck.paddling) {
			duck.tx = ev.clientX;
			duck.ty = ev.clientY;
		}
	});
	const stopPaddle = () => {
		duck.paddling = false;
	};
	on(els.game, 'pointerup', stopPaddle);
	on(els.game, 'pointercancel', stopPaddle);

	on(window, 'keydown', (/** @type {KeyboardEvent} */ e) => {
		const k = e.key.toLowerCase();
		if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
			state.keys.add(k);
			e.preventDefault();
		}
		if (k === 'm') toggleMap(state);
	});
	on(window, 'keyup', (/** @type {KeyboardEvent} */ e) => state.keys.delete(e.key.toLowerCase()));

	on(els.intro, 'pointerdown', () => begin(state, audio));

	/* map overlay */
	on(els.minimap, 'click', () => {
		if (state.started) toggleMap(state);
	});
	on(els.resume, 'click', () => closeMap(state));
	/* Tapping outside the map sails, same as the ▶ Sail button. On a small
	   phone the dimmed border is a thin target, so the title/legend chips —
	   which do nothing else — dismiss as well; only the map itself and the
	   real controls keep their taps. (A drag off the canvas retargets its
	   click to #bigmap, so panning never closes the map.) */
	on(els.mapview, 'click', (/** @type {MouseEvent} */ ev) => {
		const t = /** @type {Element | null} */ (ev.target);
		if (!t?.closest('#bigmap, #sizerow, button')) closeMap(state);
	});
	on(els.regen, 'click', () => newShift(state, true));
	for (const key of /** @type {import('./constants.js').MapSize[]} */ (Object.keys(SIZES))) {
		const btn = document.getElementById('size-' + key);
		if (!btn) continue;
		on(btn, 'click', () => {
			state.mapSize = key;
			syncSizeButtons(state);
			newShift(state, true);
		});
	}

	on(els.nextshift, 'click', () => {
		els.summary.classList.remove('open');
		state.shift++;
		newShift(state);
	});

	/* expanded map: pinch to zoom, drag to pan, tap a critter to select */
	const m = state.map;
	const mapMid = () => {
		const pts = [...m.pointers.values()];
		const p0 = /** @type {{ x: number, y: number }} */ (pts[0]);
		const p1 = /** @type {{ x: number, y: number }} */ (pts[1]);
		return { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
	};
	on(els.bigmap, 'pointerdown', (/** @type {PointerEvent} */ ev) => {
		els.bigmap.setPointerCapture(ev.pointerId);
		const r = els.bigmap.getBoundingClientRect();
		m.pointers.set(ev.pointerId, { x: ev.clientX - r.left, y: ev.clientY - r.top });
		m.moved = 0;
		if (m.pointers.size === 2) {
			const p = [...m.pointers.values()];
			const p0 = /** @type {{ x: number, y: number }} */ (p[0]);
			const p1 = /** @type {{ x: number, y: number }} */ (p[1]);
			m.pinchDist = Math.hypot(p0.x - p1.x, p0.y - p1.y);
		} else {
			const pt = /** @type {{ x: number, y: number }} */ (m.pointers.get(ev.pointerId));
			m.panStart = { x: pt.x, y: pt.y, panX: m.panX, panY: m.panY };
		}
		// double-tap resets zoom
		const nowT = performance.now();
		if (nowT - m.lastTapT < 300) {
			m.zoom = 1;
			m.panX = m.panY = 0;
		}
		m.lastTapT = nowT;
	});
	on(els.bigmap, 'pointermove', (/** @type {PointerEvent} */ ev) => {
		if (!m.pointers.has(ev.pointerId)) return;
		const r = els.bigmap.getBoundingClientRect();
		const nx = ev.clientX - r.left,
			ny = ev.clientY - r.top;
		const prev = /** @type {{ x: number, y: number }} */ (m.pointers.get(ev.pointerId));
		m.moved += Math.abs(nx - prev.x) + Math.abs(ny - prev.y);
		m.pointers.set(ev.pointerId, { x: nx, y: ny });
		if (m.pointers.size === 2) {
			const p = [...m.pointers.values()];
			const p0 = /** @type {{ x: number, y: number }} */ (p[0]);
			const p1 = /** @type {{ x: number, y: number }} */ (p[1]);
			const dist = Math.hypot(p0.x - p1.x, p0.y - p1.y);
			if (m.pinchDist > 0) {
				const mid = mapMid();
				const before = m.zoom;
				m.zoom = clamp(m.zoom * (dist / m.pinchDist), 1, 4);
				// zoom toward the pinch midpoint
				const k = m.zoom / before - 1;
				m.panX -= (mid.x - els.bigmap.width / state.view.dpr / 2) * k;
				m.panY -= (mid.y - els.bigmap.height / state.view.dpr / 2) * k;
				clampMapPan(state);
			}
			m.pinchDist = dist;
		} else if (m.panStart && m.zoom > 1.001) {
			m.panX = m.panStart.panX + (nx - m.panStart.x);
			m.panY = m.panStart.panY + (ny - m.panStart.y);
			clampMapPan(state);
		}
	});
	/** @param {PointerEvent} ev */
	const mapPointerEnd = (ev) => {
		if (!m.pointers.has(ev.pointerId)) return;
		const wasTap = m.pointers.size === 1 && m.moved < 8;
		const pt = /** @type {{ x: number, y: number }} */ (m.pointers.get(ev.pointerId));
		m.pointers.delete(ev.pointerId);
		if (m.pointers.size < 2) m.pinchDist = 0;
		if (m.pointers.size === 0 && wasTap) mapTap(state, pt.x, pt.y);
		if (m.pointers.size === 1) {
			const rem = /** @type {{ x: number, y: number }} */ ([...m.pointers.values()][0]);
			m.panStart = { x: rem.x, y: rem.y, panX: m.panX, panY: m.panY };
		}
	};
	on(els.bigmap, 'pointerup', mapPointerEnd);
	on(els.bigmap, 'pointercancel', mapPointerEnd);

	return () => {
		for (const fn of cleanups) fn();
	};
}
