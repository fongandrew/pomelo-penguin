/**
 * The DOM boundary: element lookup (`findUIElements`), keyboard construction
 * (`buildKeyboard`), and the concrete `Effects` implementation (`createEffects`).
 * Everything that touches the DOM or localStorage lives here, so the rest of the
 * game can be exercised with a stub Effects object in tests. All element access
 * is null-guarded.
 */

import { BEST_KEY } from './constants.js';
import { BLACK, nameToMidi, WHITE } from './pitch.js';

/**
 * @typedef {object} UIElements
 * @property {HTMLElement | null} score
 * @property {HTMLElement | null} streakVal
 * @property {HTMLElement | null} streakFlames
 * @property {HTMLElement | null} keyboard
 * @property {HTMLElement | null} startScreen
 * @property {HTMLElement | null} resultsScreen
 * @property {HTMLElement | null} resMood
 * @property {HTMLElement | null} resTitle
 * @property {HTMLElement | null} resScore
 * @property {HTMLElement | null} resBest
 * @property {HTMLElement | null} resNewBest
 * @property {HTMLElement | null} rotate
 * @property {HTMLElement | null} startBtn
 * @property {HTMLElement | null} againBtn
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
 * @property {(noteSet: string[]) => void} highlightNoteSet
 * @property {(payload: ResultsPayload) => void} showResults
 * @property {() => void} hideOverlays
 * @property {(levelId: number) => number} readBest
 * @property {(levelId: number, value: number) => void} writeBest
 */

/** @returns {UIElements} */
export function findUIElements() {
	return {
		score: document.getElementById('scoreVal'),
		streakVal: document.getElementById('streakVal'),
		streakFlames: document.getElementById('streakFlames'),
		keyboard: document.getElementById('keyboard'),
		startScreen: document.getElementById('start'),
		resultsScreen: document.getElementById('results'),
		resMood: document.getElementById('resMood'),
		resTitle: document.getElementById('resTitle'),
		resScore: document.getElementById('resScore'),
		resBest: document.getElementById('resBest'),
		resNewBest: document.getElementById('resNewBest'),
		rotate: document.getElementById('rotate'),
		startBtn: document.getElementById('startBtn'),
		againBtn: document.getElementById('againBtn'),
	};
}

/**
 * Build the two-octave on-screen keyboard into `container`: 15 white keys as
 * flex children, 10 black keys absolutely positioned over the gaps. Each key
 * carries a `data-midi` attribute the input layer reads.
 *
 * @param {HTMLElement} container
 */
export function buildKeyboard(container) {
	container.innerHTML = '';
	for (const [letter, , midi] of WHITE) {
		const el = document.createElement('div');
		el.className = 'wkey';
		el.dataset['midi'] = String(midi);
		const name = document.createElement('span');
		name.className = 'name';
		name.textContent = letter;
		el.appendChild(name);
		container.appendChild(el);
	}
	const whitePct = 100 / WHITE.length;
	for (const [whiteIdx, midi] of BLACK) {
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
		highlightNoteSet(noteSet) {
			const active = new Set(noteSet.map(nameToMidi));
			els.keyboard?.querySelectorAll('[data-midi]').forEach((el) => {
				const midi = Number(/** @type {HTMLElement} */ (el).dataset['midi']);
				el.classList.toggle('active', active.has(midi));
			});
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
			if (els.resScore) els.resScore.textContent = String(score);
			if (els.resBest) els.resBest.textContent = String(bestStreak);
			if (els.resNewBest) els.resNewBest.classList.toggle('hidden', !isNewBest);
			els.resultsScreen?.classList.remove('hidden');
		},
		hideOverlays() {
			els.startScreen?.classList.add('hidden');
			els.resultsScreen?.classList.add('hidden');
		},
		readBest(levelId) {
			return parseInt(localStorage.getItem(`${BEST_KEY}_${levelId}`) || '0', 10);
		},
		writeBest(levelId, value) {
			localStorage.setItem(`${BEST_KEY}_${levelId}`, String(value));
		},
	};
}
