/**
 * DOM writes. Kept away from the canvas code so the render path stays a pure
 * function of state.
 */

import { hueOf } from './render.js';

/** @typedef {import('./state.js').State} State */

/**
 * @param {State} state
 */
export function renderChips(state) {
	const { els } = state;
	els.status.textContent = state.status;
	els.status.className = `chip ${state.status}`;
	els.roomcode.textContent = state.room || '—';
	els.slotchip.textContent = state.slot >= 0 ? `slot ${state.slot}` : 'slot —';
	els.rtt.textContent = state.net ? `${Math.round(state.net.clock.rtt)} ms` : '— ms';
}

/**
 * @param {State} state
 */
export function renderPlayers(state) {
	const { els } = state;
	const rows = [...state.players.values()]
		.sort((a, b) => a.slot - b.slot)
		.map((p) => {
			const score = state.coins.filter((c) => c.takenBy === p.slot).length;
			const dim = p.connected ? '' : ' style="opacity:.45"';
			return `<span class="chip"${dim}><span style="color:${hueOf(p.slot)}">●</span> ${escapeHtml(
				p.name,
			)} · ${score}</span>`;
		});
	els.players.innerHTML = rows.join('');
}

/**
 * @param {State} state
 * @param {string} message
 */
export function showLobbyError(state, message) {
	state.els.lobbyerr.textContent = message;
}

/**
 * @param {State} state
 */
export function hideLobby(state) {
	state.els.lobby.classList.add('hidden');
}

/**
 * @param {string} raw
 * @returns {string}
 */
function escapeHtml(raw) {
	return raw.replace(
		/[&<>"']/g,
		(ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch,
	);
}
