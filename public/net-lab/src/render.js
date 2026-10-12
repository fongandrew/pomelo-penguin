/**
 * Canvas drawing. Everything visible here is a readout of engine state — a
 * stale remote dot goes translucent, a pending coin grab pulses, a frozen
 * player greys out. That's the point of the harness: make the network
 * behaviour visible without a debugger.
 */

import { hazards } from './game.js';
import { WORLD } from './state.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Dot} Dot */

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {Map<number, { value: Dot, stale: boolean }>} remotes
 */
export function render(ctx, state, remotes) {
	const { view } = state;
	ctx.save();
	ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
	ctx.clearRect(0, 0, view.w, view.h);
	ctx.fillStyle = '#10151c';
	ctx.fillRect(0, 0, view.w, view.h);

	ctx.translate(view.ox, view.oy);
	ctx.scale(view.scale, view.scale);

	// Play area
	ctx.strokeStyle = '#2b3a4a';
	ctx.lineWidth = 2 / view.scale;
	ctx.strokeRect(0, 0, WORLD, WORLD);

	// Seed-derived hazards. No network state involved at all — if these differ
	// between two screens, determinism is broken.
	const tick = state.net ? state.net.serverNow() : 0;
	ctx.fillStyle = '#3a2a3f';
	ctx.strokeStyle = '#7d5fa8';
	ctx.lineWidth = 2 / view.scale;
	for (const h of hazards(state.seed, tick)) {
		ctx.beginPath();
		ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
	}

	// Contested coins
	for (const coin of state.coins) {
		ctx.beginPath();
		ctx.arc(coin.x, coin.y, 22, 0, Math.PI * 2);
		if (coin.takenBy === -1) {
			ctx.fillStyle = coin.pending ? '#8a7a30' : '#d8b93c';
			ctx.fill();
		} else {
			ctx.fillStyle = 'rgba(255,255,255,0.08)';
			ctx.fill();
			ctx.strokeStyle = hueOf(coin.takenBy);
			ctx.lineWidth = 4 / view.scale;
			ctx.stroke();
		}
	}

	for (const [slot, sample] of remotes) {
		drawDot(ctx, sample.value, slot, sample.stale, false, view.scale);
	}
	if (state.joined) drawDot(ctx, state.self, state.slot, false, true, view.scale);

	ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Dot} dot
 * @param {number} slot
 * @param {boolean} stale
 * @param {boolean} isSelf
 * @param {number} scale
 */
function drawDot(ctx, dot, slot, stale, isSelf, scale) {
	ctx.save();
	// A frozen remote is drawn faded rather than hidden: "that player's link is
	// gone" is information the game wants, and vanishing them reads as a bug.
	ctx.globalAlpha = stale ? 0.35 : 1;
	ctx.beginPath();
	ctx.arc(dot.x, dot.y, 26, 0, Math.PI * 2);
	ctx.fillStyle = hueOf(slot);
	ctx.fill();
	if (isSelf) {
		ctx.strokeStyle = '#ffffff';
		ctx.lineWidth = 3 / scale;
		ctx.stroke();
	}
	ctx.restore();
}

/**
 * @param {number} slot
 * @returns {string}
 */
export function hueOf(slot) {
	if (slot < 0) return '#8fa3b8';
	return `hsl(${(slot * 47 + 200) % 360} 70% 60%)`;
}
