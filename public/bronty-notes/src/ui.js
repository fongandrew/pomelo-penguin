/**
 * The DOM boundary: element lookup (`findUIElements`), keyboard construction
 * (`buildKeyboard`), and the concrete `Effects` implementation (`createEffects`).
 * Everything that touches the DOM or localStorage lives here, so the rest of the
 * game can be exercised with a stub Effects object in tests. All element access
 * is null-guarded.
 */

import { BEST_KEY, MUTE_KEY, UNLOCKED_KEY, VOLUME_KEY } from './constants.js';
import { keyboardLayout, nameToMidi } from './pitch.js';

/** @typedef {import('./levels.js').Level} Level */
/** @typedef {import('./view.js').Clef} Clef */

/**
 * @typedef {object} UIElements
 * @property {HTMLElement | null} score
 * @property {HTMLElement | null} streakVal
 * @property {HTMLElement | null} streakFlames
 * @property {HTMLElement | null} keyboard
 * @property {HTMLElement | null} startScreen
 * @property {HTMLElement | null} levelSelect
 * @property {HTMLElement | null} levelGrid
 * @property {HTMLElement | null} resultsScreen
 * @property {HTMLElement | null} resMood
 * @property {HTMLElement | null} resTitle
 * @property {HTMLElement | null} resScore
 * @property {HTMLElement | null} resBest
 * @property {HTMLElement | null} resNewBest
 * @property {HTMLElement | null} resUnlock
 * @property {HTMLElement | null} rotate
 * @property {HTMLElement | null} practiceScreen
 * @property {HTMLElement | null} startBtn
 * @property {HTMLElement | null} againBtn
 * @property {HTMLElement | null} levelsBtn
 * @property {HTMLElement | null} practiceBtn
 * @property {HTMLElement | null} practiceBackBtn
 * @property {HTMLElement | null} muteBtn
 * @property {HTMLInputElement | null} volumeSlider
 * @property {HTMLInputElement | null} showStaffToggle
 */

/**
 * @typedef {object} ResultsPayload
 * @property {number} score Notes eaten this run.
 * @property {number} bestStreak Longest streak this run.
 * @property {number} total Total notes in the song.
 * @property {boolean} isNewBest Whether this run beat the stored best streak.
 * @property {boolean} unlockedNext Whether clearing this run unlocked a new level.
 */

/**
 * The side-effect surface threaded into the game. Each method is a no-op-safe DOM
 * poke or a localStorage read/write.
 *
 * @typedef {object} Effects
 * @property {(score: number) => void} setScore
 * @property {(streak: number) => void} setStreak
 * @property {(midi: number, on: boolean) => void} keyDown
 * @property {(clef: Clef, noteSet: string[]) => void} setupKeyboard Rebuild keyboard for a clef + highlight.
 * @property {(noteSet: string[]) => void} highlightNoteSet
 * @property {(levels: Level[], unlockedMax: number) => void} showLevelSelect
 * @property {() => void} showPractice
 * @property {(payload: ResultsPayload) => void} showResults
 * @property {() => void} hideOverlays
 * @property {(levelId: number) => number} readBest
 * @property {(levelId: number, value: number) => void} writeBest
 * @property {() => number} readUnlocked
 * @property {(levelId: number) => void} writeUnlocked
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
		startScreen: document.getElementById('start'),
		levelSelect: document.getElementById('levelSelect'),
		levelGrid: document.getElementById('levelGrid'),
		resultsScreen: document.getElementById('results'),
		resMood: document.getElementById('resMood'),
		resTitle: document.getElementById('resTitle'),
		resScore: document.getElementById('resScore'),
		resBest: document.getElementById('resBest'),
		resNewBest: document.getElementById('resNewBest'),
		resUnlock: document.getElementById('resUnlock'),
		rotate: document.getElementById('rotate'),
		practiceScreen: document.getElementById('practice'),
		startBtn: document.getElementById('startBtn'),
		againBtn: document.getElementById('againBtn'),
		levelsBtn: document.getElementById('levelsBtn'),
		practiceBtn: document.getElementById('practiceBtn'),
		practiceBackBtn: document.getElementById('practiceBackBtn'),
		muteBtn: document.getElementById('muteBtn'),
		volumeSlider: /** @type {HTMLInputElement | null} */ (document.getElementById('volume')),
		showStaffToggle: /** @type {HTMLInputElement | null} */ (
			document.getElementById('showStaffToggle')
		),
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
		setupKeyboard(clef, noteSet) {
			if (els.keyboard) buildKeyboard(els.keyboard, clef);
			this.highlightNoteSet(noteSet);
		},
		highlightNoteSet(noteSet) {
			const active = new Set(noteSet.map(nameToMidi));
			els.keyboard?.querySelectorAll('[data-midi]').forEach((el) => {
				const midi = Number(/** @type {HTMLElement} */ (el).dataset['midi']);
				el.classList.toggle('active', active.has(midi));
			});
		},
		showLevelSelect(levels, unlockedMax) {
			const grid = els.levelGrid;
			if (grid) {
				grid.innerHTML = '';
				for (const lvl of levels) {
					const locked = lvl.id > unlockedMax;
					const card = document.createElement('button');
					card.className = 'level-card' + (locked ? ' locked' : '');
					card.disabled = locked;
					// Only unlocked cards carry a target; the input layer ignores the rest.
					if (!locked) card.dataset['level'] = String(lvl.id);
					const num = document.createElement('span');
					num.className = 'lvl-num';
					num.textContent = locked ? '🔒' : String(lvl.id);
					const name = document.createElement('span');
					name.className = 'lvl-name';
					name.textContent = lvl.name;
					card.append(num, name);
					grid.appendChild(card);
				}
			}
			els.startScreen?.classList.add('hidden');
			els.resultsScreen?.classList.add('hidden');
			els.practiceScreen?.classList.add('hidden');
			els.levelSelect?.classList.remove('hidden');
		},
		showPractice() {
			els.startScreen?.classList.add('hidden');
			els.levelSelect?.classList.add('hidden');
			els.resultsScreen?.classList.add('hidden');
			els.practiceScreen?.classList.remove('hidden');
		},
		showResults({ score, bestStreak, total, isNewBest, unlockedNext }) {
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
			if (els.resScore) els.resScore.textContent = String(score);
			if (els.resBest) els.resBest.textContent = String(bestStreak);
			if (els.resNewBest) els.resNewBest.classList.toggle('hidden', !isNewBest);
			if (els.resUnlock) els.resUnlock.classList.toggle('hidden', !unlockedNext);
			els.resultsScreen?.classList.remove('hidden');
		},
		hideOverlays() {
			els.startScreen?.classList.add('hidden');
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
		readUnlocked() {
			// Level 1 is always unlocked.
			return Math.max(1, parseInt(localStorage.getItem(UNLOCKED_KEY) || '1', 10));
		},
		writeUnlocked(levelId) {
			localStorage.setItem(UNLOCKED_KEY, String(levelId));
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
