/**
 * The win-screen confetti burst, drawn on its own canvas. A short particle
 * simulation under gravity; honours reduced-motion by no-opping. Returns a
 * `{ fire, resize }` controller closing over the canvas and particle pool.
 */

import { pick, rnd } from './util.js';

/**
 * @typedef {object} Particle
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} g
 * @property {number} s
 * @property {string} c
 * @property {number} rot
 * @property {number} vr
 * @property {number} life
 */

/**
 * @typedef {object} Confetti
 * @property {() => void} fire    Launch a burst from the canvas centre.
 * @property {() => void} resize  Re-sync the backing store to the element size.
 */

/**
 * @param {HTMLCanvasElement} cv
 * @param {boolean} reduce
 * @returns {Confetti}
 */
export function createConfetti(cv, reduce) {
	const ctx = cv.getContext('2d');
	/** @type {Particle[]} */
	let parts = [];
	/** @type {number | null} */
	let raf = null;

	function resize() {
		cv.width = cv.clientWidth;
		cv.height = cv.clientHeight;
	}

	function tick() {
		if (!ctx) return;
		ctx.clearRect(0, 0, cv.width, cv.height);
		let alive = false;
		for (const p of parts) {
			if (p.life <= 0) continue;
			alive = true;
			p.vy += p.g;
			p.x += p.vx;
			p.y += p.vy;
			p.rot += p.vr;
			p.life--;
			ctx.save();
			ctx.translate(p.x, p.y);
			ctx.rotate(p.rot);
			ctx.fillStyle = p.c;
			ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6);
			ctx.restore();
		}
		if (alive) raf = requestAnimationFrame(tick);
		else ctx.clearRect(0, 0, cv.width, cv.height);
	}

	function fire() {
		if (reduce || !ctx) return;
		resize();
		const cols = ['#54bf52', '#4aa3e0', '#a96ad1', '#ff9b42', '#ff77b3', '#f3c623'];
		parts = [];
		for (let i = 0; i < 130; i++) {
			parts.push({
				x: cv.width / 2,
				y: cv.height * 0.35,
				vx: rnd(-6, 6),
				vy: rnd(-11, -3),
				g: 0.22,
				s: rnd(5, 11),
				c: pick(cols),
				rot: rnd(0, 6),
				vr: rnd(-0.3, 0.3),
				life: rnd(60, 120),
			});
		}
		if (raf !== null) cancelAnimationFrame(raf);
		tick();
	}

	return { fire, resize };
}
