/**
 * DOM HUD: live score/combo/timer/charge, overlay visibility per phase, the
 * results breakdown with best-score persistence, and the finish confetti
 * (spec §9: avalanche of cuteness). `sync` runs every frame and is idempotent.
 */

import { liveScore } from './scoring.js';

/** @typedef {import('./state.js').State} State */

const BEST_KEY = 'panda-roll:best';

/**
 * @typedef {object} UIElements
 * @property {HTMLElement | null} hud
 * @property {HTMLElement | null} scoreVal
 * @property {HTMLElement | null} comboChip
 * @property {HTMLElement | null} comboVal
 * @property {HTMLElement | null} comboFill
 * @property {HTMLElement | null} timeVal
 * @property {HTMLElement | null} chargeMeter
 * @property {HTMLElement | null} chargeFill
 * @property {HTMLElement | null} formChip
 * @property {HTMLElement | null} title
 * @property {HTMLElement | null} titleBest
 * @property {HTMLElement | null} pauseOverlay
 * @property {HTMLElement | null} results
 * @property {HTMLElement | null} resCollect
 * @property {HTMLElement | null} resCombo
 * @property {HTMLElement | null} resTime
 * @property {HTMLElement | null} resAir
 * @property {HTMLElement | null} resTotal
 * @property {HTMLElement | null} resClock
 * @property {HTMLElement | null} resBest
 * @property {HTMLElement | null} resNewBest
 * @property {HTMLElement | null} confetti
 * @property {HTMLElement | null} rotate
 * @property {HTMLElement | null} stickZone
 * @property {HTMLElement | null} stickBase
 * @property {HTMLElement | null} stickNub
 * @property {HTMLElement | null} jumpBtn
 * @property {HTMLElement | null} tuckBtn
 * @property {HTMLElement | null} pauseBtn
 * @property {HTMLElement | null} muteBtn
 * @property {HTMLElement | null} resumeBtn
 * @property {HTMLElement | null} restartBtn
 * @property {HTMLElement | null} quitBtn
 * @property {HTMLElement | null} retryBtn
 * @property {HTMLElement | null} menuBtn
 */

/** @returns {UIElements} */
export function findUIElements() {
	/** @param {string} id */
	const get = (id) => document.getElementById(id);
	return {
		hud: get('hud'),
		scoreVal: get('scoreVal'),
		comboChip: get('comboChip'),
		comboVal: get('comboVal'),
		comboFill: get('comboFill'),
		timeVal: get('timeVal'),
		chargeMeter: get('chargeMeter'),
		chargeFill: get('chargeFill'),
		formChip: get('formChip'),
		title: get('title'),
		titleBest: get('titleBest'),
		pauseOverlay: get('pauseOverlay'),
		results: get('results'),
		resCollect: get('resCollect'),
		resCombo: get('resCombo'),
		resTime: get('resTime'),
		resAir: get('resAir'),
		resTotal: get('resTotal'),
		resClock: get('resClock'),
		resBest: get('resBest'),
		resNewBest: get('resNewBest'),
		confetti: get('confetti'),
		rotate: get('rotate'),
		stickZone: get('stickZone'),
		stickBase: get('stickBase'),
		stickNub: get('stickNub'),
		jumpBtn: get('jumpBtn'),
		tuckBtn: get('tuckBtn'),
		pauseBtn: get('pauseBtn'),
		muteBtn: get('muteBtn'),
		resumeBtn: get('resumeBtn'),
		restartBtn: get('restartBtn'),
		quitBtn: get('quitBtn'),
		retryBtn: get('retryBtn'),
		menuBtn: get('menuBtn'),
	};
}

/**
 * mm:ss.t run clock.
 *
 * @param {number} s
 * @returns {string}
 */
export function formatTime(s) {
	const m = Math.floor(s / 60);
	const rest = s - m * 60;
	const tenths = Math.floor(rest * 10) / 10;
	return `${m}:${tenths < 10 ? '0' : ''}${tenths.toFixed(1)}`;
}

/** @returns {number} */
function readBest() {
	try {
		return Number(localStorage.getItem(BEST_KEY)) || 0;
	} catch {
		return 0;
	}
}

/** @param {number} score */
function writeBest(score) {
	try {
		localStorage.setItem(BEST_KEY, String(score));
	} catch {
		// Best-effort persistence only.
	}
}

/**
 * @param {UIElements} els
 * @returns {{ sync: (state: State) => void }}
 */
export function createHud(els) {
	let resultShown = false;

	/**
	 * @param {HTMLElement | null} el
	 * @param {string} text
	 */
	function setText(el, text) {
		if (el && el.textContent !== text) el.textContent = text;
	}

	/**
	 * @param {HTMLElement | null} el
	 * @param {boolean} hidden
	 */
	function setHidden(el, hidden) {
		el?.classList.toggle('hidden', hidden);
	}

	/** @param {State} state */
	function showResult(state) {
		const r = state.result;
		if (!r) return;
		setText(els.resCollect, String(r.collectibles));
		setText(els.resCombo, `+${r.comboBonus}`);
		setText(els.resTime, `+${r.timeBonus}`);
		setText(els.resAir, `+${r.airBonus}`);
		setText(els.resTotal, String(r.total));
		setText(els.resClock, formatTime(r.time));
		const best = readBest();
		const isBest = r.total > best;
		if (isBest) writeBest(r.total);
		setText(els.resBest, String(Math.max(best, r.total)));
		setHidden(els.resNewBest, !isBest);
		spawnConfetti();
	}

	function spawnConfetti() {
		const holder = els.confetti;
		if (!holder) return;
		holder.replaceChildren();
		const colors = ['#ff5a5a', '#ffd23e', '#6fd86f', '#5ab8ff', '#ff8ad8', '#fff'];
		for (let i = 0; i < 60; i++) {
			const piece = document.createElement('i');
			piece.style.left = `${Math.random() * 100}%`;
			piece.style.background = colors[i % colors.length] ?? '#fff';
			piece.style.animationDelay = `${Math.random() * 1.2}s`;
			piece.style.animationDuration = `${2 + Math.random() * 2}s`;
			holder.appendChild(piece);
		}
	}

	/** @param {State} state */
	function sync(state) {
		const playing = state.phase === 'playing';
		const paused = state.phase === 'paused';
		const finished = state.phase === 'finished';
		const title = state.phase === 'title';

		setHidden(els.title, !title);
		setHidden(els.pauseOverlay, !paused);
		setHidden(els.results, !finished);
		setHidden(els.hud, title);

		if (title) {
			const best = readBest();
			setText(els.titleBest, best > 0 ? `Best score: ${best}` : '');
			resultShown = false;
			return;
		}

		setText(els.scoreVal, String(liveScore(state)));
		setText(els.timeVal, formatTime(state.clock));

		const combo = state.combo;
		const comboLive = combo.chain >= 2;
		setHidden(els.comboChip, !comboLive);
		if (comboLive) {
			setText(els.comboVal, `×${combo.multiplier.toFixed(2)}`);
			if (els.comboFill) {
				els.comboFill.style.width = `${Math.max(0, Math.min(1, combo.timer / 2)) * 100}%`;
			}
		}

		const charge = state.panda.charge;
		setHidden(els.chargeMeter, charge < 0);
		if (charge >= 0 && els.chargeFill) {
			els.chargeFill.style.height = `${Math.round(charge * 100)}%`;
		}

		const form = state.panda.form;
		setText(els.formChip, form === 'glide' ? '🪂 glide' : form === 'walk' ? '🚶 walk' : '');
		setHidden(els.formChip, form === 'roll');

		if (finished && !resultShown) {
			resultShown = true;
			showResult(state);
		}
		if (playing) resultShown = false;
	}

	return { sync };
}
