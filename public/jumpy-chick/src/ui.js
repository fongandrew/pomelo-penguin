/**
 * The DOM boundary: element lookup (`findUIElements`) and the concrete `Effects`
 * implementation (`createEffects`). Everything that touches the DOM or
 * localStorage lives here, so the rest of the game can be exercised with a stub
 * Effects object in tests. All element access is null-guarded.
 */

import { createAudio } from './audio.js';
import { BEST_KEY, MAX_LIVES } from './constants.js';

/**
 * @typedef {object} UIElements
 * @property {HTMLElement | null} score
 * @property {HTMLElement | null} best
 * @property {HTMLElement | null} lives
 * @property {HTMLElement | null} startScreen
 * @property {HTMLElement | null} gameoverScreen
 * @property {HTMLElement | null} finalScore
 * @property {HTMLElement | null} newBest
 * @property {HTMLElement | null} startBtn
 * @property {HTMLElement | null} restartBtn
 */

/**
 * The side-effect surface threaded into update/lifecycle/state. Each method is a
 * no-op-safe DOM poke or a localStorage read/write.
 *
 * @typedef {object} Effects
 * @property {(score: number) => void} setScore
 * @property {(best: number) => void} setBest
 * @property {(lives: number, losingIndex?: number) => void} renderLives
 * @property {(score: number, isNewBest: boolean) => void} showGameOver
 * @property {() => void} revealGameOverOverlay
 * @property {() => void} hideOverlays
 * @property {() => number} readBest
 * @property {(best: number) => void} writeBest
 * @property {() => void} unlockAudio Prime/resume sound on a user gesture (mobile autoplay).
 * @property {() => void} playCatStomp Play a random cat sound — the chick stomped a cat.
 */

/** @returns {UIElements} */
export function findUIElements() {
	return {
		score: document.getElementById('score'),
		best: document.getElementById('best'),
		lives: document.getElementById('lives'),
		startScreen: document.getElementById('start-screen'),
		gameoverScreen: document.getElementById('gameover-screen'),
		finalScore: document.getElementById('final-score'),
		newBest: document.getElementById('new-best'),
		startBtn: document.getElementById('start-btn'),
		restartBtn: document.getElementById('restart-btn'),
	};
}

/**
 * Build the Effects object bound to a set of DOM elements.
 *
 * @param {UIElements} els
 * @returns {Effects}
 */
export function createEffects(els) {
	const audio = createAudio();
	return {
		setScore(score) {
			if (els.score) els.score.textContent = String(score);
		},
		setBest(best) {
			if (els.best) els.best.textContent = 'BEST ' + best;
		},
		renderLives(lives, losingIndex = -1) {
			const livesEl = els.lives;
			if (!livesEl) return;
			livesEl.innerHTML = '';
			for (let i = 0; i < MAX_LIVES; i++) {
				const h = document.createElement('span');
				h.className = 'heart';
				h.textContent = '❤️';
				if (i >= lives) h.classList.add('lost');
				if (i === losingIndex) h.classList.add('losing');
				livesEl.appendChild(h);
			}
		},
		showGameOver(score, isNewBest) {
			if (els.finalScore) els.finalScore.textContent = String(score);
			if (els.newBest) els.newBest.classList.toggle('hidden', !isNewBest);
		},
		revealGameOverOverlay() {
			if (els.gameoverScreen) els.gameoverScreen.classList.remove('hidden');
		},
		hideOverlays() {
			if (els.startScreen) els.startScreen.classList.add('hidden');
			if (els.gameoverScreen) els.gameoverScreen.classList.add('hidden');
		},
		readBest() {
			return parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
		},
		writeBest(best) {
			localStorage.setItem(BEST_KEY, String(best));
		},
		unlockAudio() {
			audio.unlock();
		},
		playCatStomp() {
			audio.playCat();
		},
	};
}
