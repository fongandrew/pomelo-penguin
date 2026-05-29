/**
 * UI module — DOM-side HUD + level-complete + game-complete overlays.
 * Read-only against state. Called every frame from main.js's draw loop;
 * cheap because it's just text/class toggling.
 */

import { cheeseRemainingInLevel } from './world.js';

/** @typedef {import('./world.js').State} State */

/**
 * @typedef {object} UIElements
 * @property {HTMLElement | null} cheeseCount
 * @property {HTMLElement | null} hearts
 * @property {HTMLElement | null} rock
 * @property {HTMLElement | null} levelCompleteOverlay
 * @property {HTMLElement | null} gameCompleteOverlay
 */

/** @returns {UIElements} */
export function findUIElements() {
	return {
		cheeseCount: document.getElementById('hud-cheese'),
		hearts: document.getElementById('hud-hearts'),
		rock: document.getElementById('hud-rock'),
		levelCompleteOverlay: document.getElementById('level-complete-overlay'),
		gameCompleteOverlay: document.getElementById('game-complete-overlay'),
	};
}

/**
 * @param {UIElements} els
 * @param {State} state
 */
export function updateUI(els, state) {
	if (els.cheeseCount) {
		const remaining = cheeseRemainingInLevel(state);
		const total = countTotalCheese(state);
		const collected = total - remaining;
		els.cheeseCount.textContent = `🧀 ${collected} / ${total}`;
	}
	if (els.hearts) {
		els.hearts.textContent = renderHearts(state.lobster.hearts, state.lobster.maxHearts);
	}
	toggleHidden(els.rock, !state.lobster.carryingRock);
	toggleHidden(els.levelCompleteOverlay, !(state.levelComplete && !state.gameComplete));
	toggleHidden(els.gameCompleteOverlay, !state.gameComplete);
}

/**
 * @param {number} current
 * @param {number} max
 */
function renderHearts(current, max) {
	const safeCurrent = Math.max(0, Math.min(current, max));
	return '❤️'.repeat(safeCurrent) + '🤍'.repeat(max - safeCurrent);
}

/**
 * @param {State} state
 * @returns {number}
 */
function countTotalCheese(state) {
	let total = 0;
	for (const room of Object.values(state.level.rooms)) total += room.cheeseTiles.length;
	return total;
}

/**
 * @param {HTMLElement | null} el
 * @param {boolean} hidden
 */
function toggleHidden(el, hidden) {
	if (!el) return;
	el.classList.toggle('hidden', hidden);
}
