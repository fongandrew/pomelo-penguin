/**
 * The DOM boundary: element lookup (`findUIElements`), keyboard construction
 * (`buildKeyboard`), and the concrete `Effects` implementation (`createEffects`).
 * Everything that touches the DOM or localStorage lives here, so the rest of the
 * game can be exercised with a stub Effects object in tests. All element access
 * is null-guarded.
 */

import { BEST_KEY, MODE, MODE_KEY, MUTE_KEY, VOLUME_KEY } from './constants.js';
import { LANDMARKS } from './levels.js';
import { keyboardLayout, nameToMidi } from './pitch.js';

/** @typedef {import('./levels.js').Level} Level */
/** @typedef {import('./view.js').Clef} Clef */
/** @typedef {import('./state.js').Mode} Mode */

/**
 * @typedef {object} UIElements
 * @property {HTMLElement | null} score
 * @property {HTMLElement | null} streakVal
 * @property {HTMLElement | null} streakFlames
 * @property {HTMLElement | null} keyboard
 * @property {HTMLElement | null} backBtn
 * @property {HTMLElement | null} levelSelect
 * @property {HTMLElement | null} levelGrid
 * @property {HTMLElement | null} modeSeg
 * @property {HTMLElement | null} resultsScreen
 * @property {HTMLElement | null} resMood
 * @property {HTMLElement | null} resTitle
 * @property {HTMLElement | null} resScore
 * @property {HTMLElement | null} resBest
 * @property {HTMLElement | null} resNewBest
 * @property {HTMLElement | null} rotate
 * @property {HTMLElement | null} practiceScreen
 * @property {HTMLElement | null} againBtn
 * @property {HTMLElement | null} levelsBtn
 * @property {HTMLElement | null} practiceBtn
 * @property {HTMLElement | null} practiceBackBtn
 * @property {HTMLElement | null} practiceClefSeg
 * @property {HTMLElement | null} muteBtn
 * @property {HTMLInputElement | null} volumeSlider
 * @property {HTMLElement | null} hud
 */

/**
 * @typedef {object} ResultsPayload
 * @property {number} score Notes eaten this run.
 * @property {number} bestStreak Longest streak this run.
 * @property {number} total Total notes in the song.
 * @property {boolean} isNewBest Whether this run beat the stored best streak.
 */

/**
 * The side-effect surface threaded into the game. Each method is a no-op-safe DOM
 * poke or a localStorage read/write.
 *
 * @typedef {object} Effects
 * @property {(score: number) => void} setScore
 * @property {(streak: number) => void} setStreak
 * @property {(midi: number, on: boolean) => void} keyDown
 * @property {(clef: Clef) => void} setupKeyboard Rebuild keyboard for a clef + highlight its landmarks.
 * @property {(levels: Level[]) => void} showLevelSelect
 * @property {() => void} showPractice
 * @property {(clef: Clef) => void} setPracticeClefUI Highlight the active free-play clef.
 * @property {(mode: Mode) => void} setModeUI Highlight the active play mode in the picker.
 * @property {(visible: boolean) => void} setBackVisible Show/hide the in-game back button.
 * @property {(visible: boolean) => void} setHudVisible Show/hide the score/streak HUD (hidden off the play screen).
 * @property {(payload: ResultsPayload) => void} showResults
 * @property {() => void} hideOverlays
 * @property {(levelId: number) => number} readBest
 * @property {(levelId: number, value: number) => void} writeBest
 * @property {() => Mode} readMode
 * @property {(mode: Mode) => void} writeMode
 * @property {(muted: boolean) => void} setMuteUI
 * @property {(volume: number) => void} setVolumeUI
 * @property {() => boolean} readMuted
 * @property {(muted: boolean) => void} writeMuted
 * @property {() => number} readVolume
 * @property {(volume: number) => void} writeVolume
 */

/** @returns {UIElements} */
export function findUIElements() {
	return {
		score: document.getElementById('scoreVal'),
		streakVal: document.getElementById('streakVal'),
		streakFlames: document.getElementById('streakFlames'),
		keyboard: document.getElementById('keyboard'),
		backBtn: document.getElementById('backBtn'),
		levelSelect: document.getElementById('levelSelect'),
		levelGrid: document.getElementById('levelGrid'),
		modeSeg: document.getElementById('modeSeg'),
		resultsScreen: document.getElementById('results'),
		resMood: document.getElementById('resMood'),
		resTitle: document.getElementById('resTitle'),
		resScore: document.getElementById('resScore'),
		resBest: document.getElementById('resBest'),
		resNewBest: document.getElementById('resNewBest'),
		rotate: document.getElementById('rotate'),
		practiceScreen: document.getElementById('practice'),
		againBtn: document.getElementById('againBtn'),
		levelsBtn: document.getElementById('levelsBtn'),
		practiceBtn: document.getElementById('practiceBtn'),
		practiceBackBtn: document.getElementById('practiceBackBtn'),
		practiceClefSeg: document.getElementById('practiceClefSeg'),
		muteBtn: document.getElementById('muteBtn'),
		volumeSlider: /** @type {HTMLInputElement | null} */ (document.getElementById('volume')),
		hud: document.getElementById('hud'),
	};
}

/**
 * Build the two-octave on-screen keyboard for a clef into `container`: 15 white
 * keys as flex children, 10 black keys absolutely positioned over the gaps. Each
 * key carries a `data-midi` attribute the input layer reads. Bass re-anchors the
 * window to C2–C4, treble to C4–C6 (spec §4).
 *
 * @param {HTMLElement} container
 * @param {Clef} [clef]
 */
export function buildKeyboard(container, clef = 'treble') {
	const { white, black } = keyboardLayout(clef);
	container.innerHTML = '';
	for (const [letter, , midi] of white) {
		const el = document.createElement('div');
		el.className = 'wkey';
		el.dataset['midi'] = String(midi);
		const name = document.createElement('span');
		name.className = 'name';
		name.textContent = letter;
		el.appendChild(name);
		container.appendChild(el);
	}
	const whitePct = 100 / white.length;
	for (const [whiteIdx, midi] of black) {
		const el = document.createElement('div');
		el.className = 'bkey';
		el.dataset['midi'] = String(midi);
		el.style.left = (whiteIdx + 1) * whitePct + '%';
		container.appendChild(el);
	}
}

/**
 * Mark the button whose `data-<attr>` equals `value` as `.active` within a
 * segmented control, clearing the others.
 *
 * @param {HTMLElement | null} seg
 * @param {string} attr
 * @param {string} value
 */
function highlightSegment(seg, attr, value) {
	seg?.querySelectorAll('[data-' + attr + ']').forEach((el) => {
		el.classList.toggle('active', /** @type {HTMLElement} */ (el).dataset[attr] === value);
	});
}

/**
 * Build the Effects object bound to a set of DOM elements.
 *
 * @param {UIElements} els
 * @returns {Effects}
 */
export function createEffects(els) {
	/** @param {number} midi */
	const keyEl = (midi) => els.keyboard?.querySelector(`[data-midi="${midi}"]`) ?? null;

	return {
		setScore(score) {
			if (els.score) els.score.textContent = String(score);
		},
		setStreak(streak) {
			if (els.streakVal) els.streakVal.textContent = String(streak);
			if (els.streakFlames) {
				els.streakFlames.textContent = '🍃'.repeat(Math.min(streak, 5));
			}
		},
		keyDown(midi, on) {
			keyEl(midi)?.classList.toggle('down', on);
		},
		setupKeyboard(clef) {
			if (els.keyboard) buildKeyboard(els.keyboard, clef);
			// Only the clef's landmark anchors are highlighted (gold); every other
			// key stays plain so the kid hunts for it.
			const landmarks = new Set((LANDMARKS[clef] ?? []).map(nameToMidi));
			els.keyboard?.querySelectorAll('[data-midi]').forEach((el) => {
				const midi = Number(/** @type {HTMLElement} */ (el).dataset['midi']);
				el.classList.toggle('landmark', landmarks.has(midi));
			});
		},
		showLevelSelect(levels) {
			const grid = els.levelGrid;
			if (grid) {
				grid.innerHTML = '';
				for (const lvl of levels) {
					const card = document.createElement('button');
					card.className = 'level-card';
					card.dataset['level'] = String(lvl.id);
					const num = document.createElement('span');
					num.className = 'lvl-num';
					num.textContent = String(lvl.id);
					const name = document.createElement('span');
					name.className = 'lvl-name';
					name.textContent = lvl.name;
					card.append(num, name);
					grid.appendChild(card);
				}
			}
			els.resultsScreen?.classList.add('hidden');
			els.practiceScreen?.classList.add('hidden');
			els.levelSelect?.classList.remove('hidden');
		},
		showPractice() {
			els.levelSelect?.classList.add('hidden');
			els.resultsScreen?.classList.add('hidden');
			els.practiceScreen?.classList.remove('hidden');
		},
		setPracticeClefUI(clef) {
			highlightSegment(els.practiceClefSeg, 'clef', clef);
		},
		setModeUI(mode) {
			highlightSegment(els.modeSeg, 'mode', mode);
		},
		setBackVisible(visible) {
			els.backBtn?.classList.toggle('hidden', !visible);
		},
		setHudVisible(visible) {
			els.hud?.classList.toggle('hidden', !visible);
		},
		showResults({ score, bestStreak, total, isNewBest }) {
			const ratio = total > 0 ? score / total : 0;
			const mood = ratio > 0.8 ? '🤩' : ratio > 0.55 ? '😄' : ratio > 0.3 ? '🙂' : '😟';
			const title =
				ratio > 0.8
					? 'Bronty is STUFFED!'
					: ratio > 0.55
						? 'Yum yum!'
						: ratio > 0.3
							? 'Nice munching!'
							: 'Keep practicing!';
			if (els.resMood) els.resMood.textContent = mood;
			if (els.resTitle) els.resTitle.textContent = title;
			if (els.resScore) els.resScore.textContent = `${score} / ${total}`;
			if (els.resBest) els.resBest.textContent = String(bestStreak);
			if (els.resNewBest) els.resNewBest.classList.toggle('hidden', !isNewBest);
			els.resultsScreen?.classList.remove('hidden');
		},
		hideOverlays() {
			els.levelSelect?.classList.add('hidden');
			els.resultsScreen?.classList.add('hidden');
			els.practiceScreen?.classList.add('hidden');
		},
		readBest(levelId) {
			return parseInt(localStorage.getItem(`${BEST_KEY}_${levelId}`) || '0', 10);
		},
		writeBest(levelId, value) {
			localStorage.setItem(`${BEST_KEY}_${levelId}`, String(value));
		},
		readMode() {
			return localStorage.getItem(MODE_KEY) === MODE.TIME ? MODE.TIME : MODE.TURN;
		},
		writeMode(mode) {
			localStorage.setItem(MODE_KEY, mode);
		},
		setMuteUI(muted) {
			if (els.muteBtn) els.muteBtn.textContent = muted ? '🔇' : '🔊';
		},
		setVolumeUI(volume) {
			if (els.volumeSlider) els.volumeSlider.value = String(Math.round(volume * 100));
		},
		readMuted() {
			return localStorage.getItem(MUTE_KEY) === '1';
		},
		writeMuted(muted) {
			localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
		},
		readVolume() {
			const raw = localStorage.getItem(VOLUME_KEY);
			const v = raw === null ? 0.8 : parseFloat(raw);
			return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.8;
		},
		writeVolume(volume) {
			localStorage.setItem(VOLUME_KEY, String(volume));
		},
	};
}
