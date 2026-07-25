/**
 * DOM effects: tray, toasts, overlays (level select + end card), hint, charge
 * fill, and the audio passthrough. Everything the game pokes outside the
 * canvas goes through the `Effects` object so game.js never touches the DOM
 * directly (and tests can stub it with plain functions).
 */

import { createAudio } from './audio.js';
import { ITEM_LABEL, itemSVG } from './items.js';
import { LEVELS } from './levels.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./items.js').ItemKind} ItemKind */
/** @typedef {import('./audio.js').SoundName} SoundName */

/**
 * @typedef {object} UIElements
 * @property {HTMLElement | null} levelLabel
 * @property {HTMLElement | null} tray
 * @property {HTMLElement | null} hint
 * @property {HTMLElement | null} toast
 * @property {HTMLElement | null} selectScreen
 * @property {HTMLElement | null} levelCards
 * @property {HTMLElement | null} helpScreen
 * @property {HTMLElement | null} endScreen
 * @property {HTMLElement | null} endTitle
 * @property {HTMLElement | null} endSub
 * @property {HTMLElement | null} nextBtn
 */

/** @returns {UIElements} */
export function findUIElements() {
	const $ = (/** @type {string} */ id) => document.getElementById(id);
	return {
		levelLabel: $('level-label'),
		tray: $('tray'),
		hint: $('hint'),
		toast: $('toast'),
		selectScreen: $('select-screen'),
		levelCards: $('level-cards'),
		helpScreen: $('help-screen'),
		endScreen: $('end-screen'),
		endTitle: $('end-title'),
		endSub: $('end-sub'),
		nextBtn: $('next-btn'),
	};
}

/**
 * @typedef {object} Effects
 * @property {(text: string) => void} setLevelLabel
 * @property {(state: State) => void} buildTray Rebuild the tray for the current level's kit.
 * @property {(state: State) => void} updateTray Refresh counts / empty styling.
 * @property {(fn: (kind: ItemKind, e: PointerEvent) => void) => void} setTrayHandler
 * @property {(msg: string, ms?: number) => void} toast
 * @property {() => void} showHint
 * @property {() => void} hideHint
 * @property {() => void} toggleHelp
 * @property {() => void} hideHelp
 * @property {(btn: HTMLElement, c: number, cancel: boolean) => void} setChargeFill
 * @property {(onPick: (index: number) => void) => void} showLevelSelect
 * @property {(state: State) => void} showEndCard
 * @property {() => void} hideOverlays
 * @property {(name: SoundName) => void} play
 * @property {() => void} unlockAudio
 */

/**
 * @param {UIElements} el
 * @returns {Effects}
 */
export function createEffects(el) {
	const audio = createAudio();
	/** @type {(kind: ItemKind, e: PointerEvent) => void} */
	let trayHandler = () => {};
	/** @type {Record<string, HTMLElement>} */
	let trayEls = {};
	/** @type {ReturnType<typeof setTimeout> | null} */
	let toastTimer = null;
	/** @type {ReturnType<typeof setTimeout> | null} */
	let endTimer = null;
	/** @type {ReturnType<typeof setTimeout> | null} */
	let hintTimer = null;

	/** @param {State} state */
	function updateTray(state) {
		for (const [kind, btn] of Object.entries(trayEls)) {
			const n = state.inv[/** @type {ItemKind} */ (kind)] ?? 0;
			const ct = btn.querySelector('.ct');
			if (ct) ct.textContent = String(n);
			btn.classList.toggle('empty', n <= 0);
		}
	}

	return {
		setLevelLabel(text) {
			if (el.levelLabel) el.levelLabel.textContent = text;
		},
		buildTray(state) {
			if (!el.tray) return;
			el.tray.innerHTML = '';
			trayEls = {};
			for (const kind of /** @type {ItemKind[]} */ (Object.keys(state.level.kit))) {
				const btn = document.createElement('button');
				btn.className = 'item';
				btn.dataset['kind'] = kind;
				btn.innerHTML = `<span class="ic">${itemSVG(kind)}</span><span class="nm">${ITEM_LABEL[kind]}</span><span class="ct">0</span>`;
				btn.addEventListener('pointerdown', (e) => trayHandler(kind, e));
				el.tray.appendChild(btn);
				trayEls[kind] = btn;
			}
			updateTray(state);
		},
		updateTray,
		setTrayHandler(fn) {
			trayHandler = fn;
		},
		toast(msg, ms = 2400) {
			const t = el.toast;
			if (!t) return;
			t.textContent = msg;
			t.classList.add('show');
			if (toastTimer) clearTimeout(toastTimer);
			toastTimer = setTimeout(() => t.classList.remove('show'), ms);
		},
		showHint() {
			el.hint?.classList.remove('gone');
			if (hintTimer) clearTimeout(hintTimer);
			// One short nudge, then out of the way — the ? button brings back the
			// full instructions whenever they're wanted.
			hintTimer = setTimeout(() => el.hint?.classList.add('gone'), 9000);
		},
		hideHint() {
			if (hintTimer) clearTimeout(hintTimer);
			hintTimer = null;
			el.hint?.classList.add('gone');
		},
		toggleHelp() {
			el.helpScreen?.classList.toggle('show');
		},
		hideHelp() {
			el.helpScreen?.classList.remove('show');
		},
		setChargeFill(btn, c, cancel) {
			const fill = /** @type {HTMLElement | null} */ (btn.querySelector('.fill'));
			if (fill) fill.style.height = `${c * 100}%`;
			btn.classList.toggle('cancel', cancel);
		},
		showLevelSelect(onPick) {
			if (el.levelCards && el.levelCards.childElementCount === 0) {
				LEVELS.forEach((level, i) => {
					const btn = document.createElement('button');
					btn.className = 'level-card';
					btn.innerHTML =
						`<span class="lv-emoji">${level.emoji}</span>` +
						`<span class="lv-name">${i + 1}. ${level.name}</span>` +
						`<span class="lv-tag">${level.tagline}</span>`;
					btn.addEventListener('click', () => onPick(i));
					/** @type {HTMLElement} */ (el.levelCards).appendChild(btn);
				});
			}
			if (endTimer) clearTimeout(endTimer);
			endTimer = null;
			el.endScreen?.classList.remove('show');
			el.helpScreen?.classList.remove('show');
			el.selectScreen?.classList.add('show');
		},
		showEndCard(state) {
			if (el.endTitle) el.endTitle.textContent = 'You made it! 🎉';
			if (el.endSub) el.endSub.textContent = state.level.winText;
			el.nextBtn?.classList.toggle('hidden', state.levelIndex >= LEVELS.length - 1);
			if (endTimer) clearTimeout(endTimer);
			endTimer = setTimeout(() => el.endScreen?.classList.add('show'), 650);
		},
		hideOverlays() {
			// Cancel a pending end-card reveal — Restart/Oceans within the 650ms
			// delay must not resurface a stale card over the new level.
			if (endTimer) clearTimeout(endTimer);
			endTimer = null;
			el.selectScreen?.classList.remove('show');
			el.endScreen?.classList.remove('show');
			el.helpScreen?.classList.remove('show');
		},
		play(name) {
			audio.play(name);
		},
		unlockAudio() {
			audio.unlock();
		},
	};
}
