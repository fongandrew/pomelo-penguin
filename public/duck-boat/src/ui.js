/**
 * DOM glue: element resolution, the HUD chips, and the map/summary overlays.
 * Everything here reads/writes `state` and the resolved `state.els` — canvas
 * drawing lives in render.js / map.js.
 */

import { SIZES } from './constants.js';
import { parcelsLeft, parcelValue } from './state.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Els} Els */

/**
 * Resolve the DOM elements the game drives. Throws early (with the missing
 * id) rather than null-crashing mid-game.
 *
 * @returns {Els}
 */
export function findEls() {
	/**
	 * @param {string} id
	 * @returns {HTMLElement}
	 */
	const get = (id) => {
		const el = document.getElementById(id);
		if (!el) throw new Error(`duck-boat: #${id} not found`);
		return el;
	};
	return {
		game: /** @type {HTMLCanvasElement} */ (get('game')),
		bigmap: /** @type {HTMLCanvasElement} */ (get('bigmap')),
		minicanvas: /** @type {HTMLCanvasElement} */ (get('minicanvas')),
		minimap: get('minimap'),
		moneyval: get('moneyval'),
		pkgval: get('pkgval'),
		carried: get('carried'),
		carriedval: get('carriedval'),
		mapview: get('mapview'),
		maptitle: get('maptitle'),
		mapsub: get('mapsub'),
		summary: get('summary'),
		sumsub: get('sumsub'),
		sumstats: get('sumstats'),
		intro: get('intro'),
		resume: /** @type {HTMLButtonElement} */ (get('resume')),
		regen: /** @type {HTMLButtonElement} */ (get('regen')),
		nextshift: /** @type {HTMLButtonElement} */ (get('nextshift')),
	};
}

/**
 * Open the planning-map overlay (pauses the simulation).
 *
 * @param {State} state
 */
export function openMap(state) {
	state.paused = true;
	state.selectedParcel = null;
	state.map.zoom = 1;
	state.map.panX = 0;
	state.map.panY = 0;
	state.map.pointers.clear();
	state.map.pinchDist = 0;
	state.els.maptitle.textContent = `Shift ${state.shift} · ${parcelsLeft(state)} parcels to deliver`;
	updateMapSub(state);
	syncSizeButtons(state);
	state.els.mapview.classList.add('open');
}

/** @param {State} state */
export function closeMap(state) {
	state.els.mapview.classList.remove('open');
	state.paused = false;
}

/** @param {State} state */
export function toggleMap(state) {
	if (!state.started) return;
	if (state.els.mapview.classList.contains('open')) closeMap(state);
	else openMap(state);
}

/** @param {State} state */
export function syncSizeButtons(state) {
	for (const key of Object.keys(SIZES)) {
		const btn = document.getElementById('size-' + key);
		if (btn) btn.classList.toggle('on', key === state.mapSize);
	}
}

/**
 * Describe the selected job under the map title (or the default hint).
 *
 * @param {State} state
 */
export function updateMapSub(state) {
	const p = state.selectedParcel;
	if (p && p.state !== 'done') {
		state.els.mapsub.textContent = `${p.sender.name} sends ${p.item} to ${p.receiver.name} · 🪙${parcelValue(p)}`;
	} else {
		state.els.mapsub.textContent = 'tap a critter to see who they’re sending to';
	}
}

/**
 * Fill in and open the end-of-shift summary card.
 *
 * @param {State} state
 */
export function showSummary(state) {
	const mins = Math.floor(state.stats.playTime / 60),
		secs = Math.round(state.stats.playTime % 60);
	state.els.sumsub.textContent = `all ${state.parcels.length} parcels delivered`;
	state.els.sumstats.innerHTML =
		`<div><span>Fares</span><span>🪙 ${state.stats.earned - state.stats.tips}</span></div>` +
		`<div><span>Tips kept</span><span>🪙 ${state.stats.tips}</span></div>` +
		`<div><span>Best combo</span><span>${state.stats.bestCombo ? '✨ x' + (state.stats.bestCombo + 1) : '—'}</span></div>` +
		`<div><span>Shift time</span><span>${mins}:${String(secs).padStart(2, '0')}</span></div>` +
		`<div class="big"><span>Career total</span><span>🪙 ${state.money}</span></div>`;
	state.els.summary.classList.add('open');
}

/**
 * Sync the money/parcel HUD chips (cheap dirty-flag gate). The hold is a
 * single 🎒 count rather than one icon per parcel — there's no carry limit, so
 * a list would grow without bound and run under the corner minimap on a phone.
 *
 * @param {State} state
 */
export function renderHUD(state) {
	if (!state.hudDirty) return;
	state.hudDirty = false;
	state.els.moneyval.textContent = String(state.money);
	state.els.pkgval.textContent = String(parcelsLeft(state));
	const carried = state.parcels.filter((p) => p.state === 'carried').length;
	state.els.carriedval.textContent = String(carried);
	state.els.carried.style.display = carried ? '' : 'none';
}
