/**
 * All canvas drawing. Pure read of the state — no mutation besides the ctx.
 * The camera transform maps world → canvas; the course is drawn in world
 * coordinates, then the progress strip on top in screen space.
 */

import { BUNNY_TALL, drawBunny, RABBITS } from './bunny.js';
import { canSearch, carrotPos } from './carrot.js';
import {
	BUNNY_H,
	GROUND_Y,
	REACH,
	SMASHER_BLOCK_H,
	SMASHER_BRANCH,
	SPIKE_H,
	START_X,
	TREE_TRUNK_HW,
} from './constants.js';
import { flameHeight, groundAt, segAt, smasherLift, TILE } from './course.js';
import { floorBelow, predict } from './physics.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Runner} Runner */
/** @typedef {import('./course.js').Obstacle} Obstacle */
/** @typedef {import('./course.js').Block} Block */
/** @typedef {import('./course.js').Seg} Seg */

const TAU = Math.PI * 2;

/**
 * The art's toes are its lowest pixels; drawn exactly at the ground line the
 * bunny looks like it's hovering over the grass band, so plant it a bit lower.
 */
const FOOT_SINK = 6;

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
export function draw(ctx, state) {
	const { cam, view } = state;
	const k = ctx.canvas.width / view.w;
	ctx.setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k);
	const x0 = cam.x;
	const x1 = cam.x + view.w;
	const bottom = cam.y + view.h;
	const now = state.clock;

	drawSky(ctx, state, x0, x1, bottom);
	for (const ob of state.course.obstacles) {
		if (ob.kind !== 'smasher' || ob.x1 < x0 - 200 || ob.x0 > x1 + 200) continue;
		drawHangTree(ctx, ob);
	}
	drawGround(ctx, state, x0, x1, bottom);
	drawStartFinish(ctx, state);
	drawBlocks(ctx, state, x0, x1);
	for (const ob of state.course.obstacles) {
		if (ob.x1 < x0 - 60 || ob.x0 > x1 + 60) continue;
		drawObstacle(ctx, ob, state.t, now);
	}
	drawSpots(ctx, state, x0, x1);
	drawPrediction(ctx, state);

	// Others first so they're behind the player.
	for (let i = state.runners.length - 1; i >= 0; i--) {
		drawRunner(ctx, state, /** @type {Runner} */ (state.runners[i]));
	}
	drawCarrotInWorld(ctx, state);

	for (const p of state.particles) {
		ctx.globalAlpha = Math.max(0, p.life / p.max);
		ctx.fillStyle = p.color;
		ctx.beginPath();
		ctx.arc(p.x, p.y, p.r, 0, TAU);
		ctx.fill();
	}
	ctx.globalAlpha = 1;

	ctx.setTransform(1, 0, 0, 1, 0, 0);
	drawProgress(ctx, state, ctx.canvas.width, k);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} x0
 * @param {number} x1
 * @param {number} bottom
 */
function drawSky(ctx, state, x0, x1, bottom) {
	const top = state.cam.y;
	const g = ctx.createLinearGradient(0, top, 0, GROUND_Y);
	g.addColorStop(0, '#8fd3ff');
	g.addColorStop(1, '#e4f6ff');
	ctx.fillStyle = g;
	ctx.fillRect(x0 - 2, top - 2, x1 - x0 + 4, bottom - top + 4);

	ctx.fillStyle = '#fff3a6';
	ctx.beginPath();
	ctx.arc(x1 - 120, top + 90, 38, 0, TAU);
	ctx.fill();

	// Clouds drift at 30% parallax.
	ctx.fillStyle = 'rgba(255,255,255,.9)';
	const cpx = state.cam.x * 0.3;
	for (let i = -1; i < 8; i++) {
		const base = Math.floor(cpx / 380) + i;
		const cx = base * 380 - cpx + state.cam.x + ((base * 137) % 120);
		const cy = 70 + ((base * 53) % 90);
		cloud(ctx, cx, cy);
	}

	// Rolling hills at 50% parallax.
	const hpx = state.cam.x * 0.5;
	ctx.fillStyle = '#a7dc8a';
	ctx.beginPath();
	ctx.moveTo(x0 - 2, GROUND_Y);
	for (let x = x0 - 2; x <= x1 + 22; x += 20) {
		const wx = x - state.cam.x + hpx;
		ctx.lineTo(x, GROUND_Y - 70 - Math.sin(wx / 210) * 30 - Math.sin(wx / 77) * 8);
	}
	ctx.lineTo(x1 + 22, GROUND_Y);
	ctx.fill();
	// A few far pines on the hills.
	ctx.fillStyle = '#7fc06a';
	for (let i = -1; i < 10; i++) {
		const base = Math.floor(hpx / 160) + i;
		const tx = base * 160 - hpx + state.cam.x + ((base * 71) % 60);
		const wx = tx - state.cam.x + hpx;
		const ty = GROUND_Y - 70 - Math.sin(wx / 210) * 30 - Math.sin(wx / 77) * 8;
		ctx.beginPath();
		ctx.moveTo(tx, ty - 46);
		ctx.lineTo(tx + 14, ty + 4);
		ctx.lineTo(tx - 14, ty + 4);
		ctx.fill();
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 */
function cloud(ctx, x, y) {
	ctx.beginPath();
	ctx.arc(x, y, 20, 0, TAU);
	ctx.arc(x + 22, y - 10, 24, 0, TAU);
	ctx.arc(x + 48, y, 18, 0, TAU);
	ctx.fill();
}

/**
 * The ground: every height-map segment in view. Ground above the base line is
 * built from Mario-style blocks; slides get a shiny blue ramp; pits are drawn
 * by `drawPit`.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} x0
 * @param {number} x1
 * @param {number} bottom
 */
function drawGround(ctx, state, x0, x1, bottom) {
	const course = state.course;
	for (const seg of course.ground) {
		if (seg.x1 < x0 - 4 || seg.x0 > x1 + 4) continue;
		if (seg.pit) {
			const ob = course.obstacles.find((o) => o.x0 === seg.x0);
			if (ob) drawPit(ctx, ob, state.clock, bottom);
			continue;
		}
		const slide = seg.y0 !== seg.y1;
		// Dirt below the base line, as before.
		ctx.fillStyle = '#c99a63';
		ctx.fillRect(seg.x0 - 0.5, GROUND_Y, seg.x1 - seg.x0 + 1, bottom - GROUND_Y + 2);
		ctx.fillStyle = '#b3854f';
		for (let x = Math.ceil(seg.x0 / 46) * 46; x < seg.x1 - 6; x += 46) {
			ctx.beginPath();
			ctx.ellipse(x + 10, GROUND_Y + 34 + ((x * 7) % 40), 5, 3, 0, 0, TAU);
			ctx.fill();
		}
		// Anything above the base line is stacked blocks.
		if (Math.min(seg.y0, seg.y1) < GROUND_Y) {
			ctx.save();
			ctx.beginPath();
			// Half a pixel of overlap hides seams between segments.
			ctx.moveTo(seg.x0 - 0.5, seg.y0);
			ctx.lineTo(seg.x1 + 0.5, seg.y1);
			ctx.lineTo(seg.x1 + 0.5, GROUND_Y + 1);
			ctx.lineTo(seg.x0 - 0.5, GROUND_Y + 1);
			ctx.closePath();
			ctx.clip();
			drawBricks(ctx, seg.x0 - 0.5, Math.min(seg.y0, seg.y1), seg.x1 + 0.5, GROUND_Y + 1);
			ctx.restore();
		}
		if (slide) {
			// A playground slide: a blue ramp with a white shine.
			ctx.lineCap = 'round';
			ctx.strokeStyle = '#2f8fd0';
			ctx.lineWidth = 12;
			ctx.beginPath();
			ctx.moveTo(seg.x0, seg.y0 + 4);
			ctx.lineTo(seg.x1, seg.y1 + 4);
			ctx.stroke();
			ctx.strokeStyle = '#6ec6ff';
			ctx.lineWidth = 7;
			ctx.stroke();
			ctx.strokeStyle = 'rgba(255,255,255,.8)';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.moveTo(seg.x0 + 6, seg.y0 + 1);
			ctx.lineTo(seg.x1 - 6, seg.y1 + 1);
			ctx.stroke();
			ctx.lineCap = 'butt';
		} else {
			ctx.fillStyle = '#6cc04a';
			ctx.fillRect(seg.x0 - 0.5, seg.y0 - 2, seg.x1 - seg.x0 + 1, 12);
			ctx.fillStyle = '#5aa83c';
			ctx.fillRect(seg.x0 - 0.5, seg.y0 + 8, seg.x1 - seg.x0 + 1, 3);
		}
	}
}

/**
 * Brick tiles filling a rectangle, on a grid anchored to the base line so
 * neighbouring steps line up.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 */
function drawBricks(ctx, x0, y0, x1, y1) {
	ctx.fillStyle = '#d8874e';
	ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
	ctx.strokeStyle = '#8f4f26';
	ctx.lineWidth = 2;
	const rowH = TILE / 2;
	ctx.beginPath();
	for (let y = GROUND_Y; y > y0 - rowH; y -= rowH) {
		ctx.moveTo(x0, y);
		ctx.lineTo(x1, y);
		const row = Math.round((GROUND_Y - y) / rowH);
		const off = row % 2 ? TILE / 2 : 0;
		for (let x = Math.floor((x0 - off) / TILE) * TILE + off; x < x1; x += TILE) {
			ctx.moveTo(x, y);
			ctx.lineTo(x, y - rowH);
		}
	}
	ctx.stroke();
	// A light top edge on each brick reads as a bevel.
	ctx.strokeStyle = 'rgba(255,220,180,.45)';
	ctx.lineWidth = 2;
	ctx.beginPath();
	for (let y = GROUND_Y - rowH + 2; y > y0 - rowH; y -= rowH) {
		ctx.moveTo(x0, y);
		ctx.lineTo(x1, y);
	}
	ctx.stroke();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Obstacle} p
 * @param {number} now
 * @param {number} bottom
 */
function drawPit(ctx, p, now, bottom) {
	const w = p.x1 - p.x0;
	const top = p.y;
	ctx.fillStyle = '#5a3d2a';
	ctx.fillRect(p.x0, top, w, bottom - top + 2);
	if (p.kind === 'water') {
		const wy = top + 16;
		ctx.fillStyle = '#4fb3e8';
		ctx.fillRect(p.x0, wy, w, bottom - wy + 2);
		ctx.strokeStyle = 'rgba(255,255,255,.75)';
		ctx.lineWidth = 2;
		ctx.beginPath();
		for (let x = p.x0 + 4; x < p.x1 - 4; x += 4) {
			const y = wy + Math.sin(x / 12 + now / 300) * 2;
			if (x === p.x0 + 4) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.stroke();
		ctx.strokeStyle = 'rgba(255,255,255,.5)';
		for (let i = 0; i < 3; i++) {
			const x = p.x0 + 20 + ((i * 47 + now / 40) % Math.max(1, w - 40));
			ctx.beginPath();
			ctx.moveTo(x, wy + 14 + i * 8);
			ctx.lineTo(x + 14, wy + 14 + i * 8);
			ctx.stroke();
		}
	} else {
		const g = ctx.createLinearGradient(0, top, 0, top + 60);
		g.addColorStop(0, '#5a3d2a');
		g.addColorStop(1, '#ff7a1a');
		ctx.fillStyle = g;
		ctx.fillRect(p.x0, top, w, 62);
		ctx.fillStyle = '#ff7a1a';
		ctx.fillRect(p.x0, top + 60, w, bottom - top - 58);
	}
	// Grassy lips overhang a hair.
	ctx.fillStyle = '#5aa83c';
	ctx.fillRect(p.x0 - 2, top - 2, 6, 12);
	ctx.fillRect(p.x1 - 4, top - 2, 6, 12);
}

/**
 * Floating planks and trees. Trees are solid now — you
 * bounce off them or stand on top — and they're hiding places: a searched
 * tree shakes.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} x0
 * @param {number} x1
 */
function drawBlocks(ctx, state, x0, x1) {
	for (const b of state.course.blocks) {
		if (b.x1 < x0 - 80 || b.x0 > x1 + 80) continue;
		if (b.kind === 'platform') {
			drawPlatform(ctx, b);
			continue;
		}
		const cx = (b.x0 + b.x1) / 2;
		const i = state.course.spots.findIndex((s) => s.kind === 'tree' && s.x === cx);
		const rustle = state.rustle[i] ?? 0;
		const shake = rustle > 0 ? Math.sin(rustle / 25) * 4 : 0;
		drawTree(ctx, cx, b.y1, b.y1 - b.y0, shake, state.contest.searched[i] ?? false);
	}
}

/**
 * A floating wooden plank: one solid board with a little grain and a nail
 * at each end.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Block} b
 */
function drawPlatform(ctx, b) {
	const w = b.x1 - b.x0;
	const h = b.y1 - b.y0;
	ctx.fillStyle = '#c98a4b';
	ctx.strokeStyle = '#7a4a22';
	ctx.lineWidth = 2.5;
	roundRect(ctx, b.x0, b.y0, w, h, 4);
	ctx.fill();
	ctx.stroke();
	// A lighter top edge and a darker underside give it some thickness.
	ctx.fillStyle = 'rgba(255,225,170,.6)';
	ctx.fillRect(b.x0 + 4, b.y0 + 2.5, w - 8, 3);
	ctx.fillStyle = 'rgba(90,50,20,.25)';
	ctx.fillRect(b.x0 + 3, b.y1 - 5, w - 6, 3);
	// Wood grain.
	ctx.strokeStyle = 'rgba(122,74,34,.55)';
	ctx.lineWidth = 1.2;
	ctx.beginPath();
	ctx.moveTo(b.x0 + 14, b.y0 + h * 0.45);
	ctx.quadraticCurveTo(b.x0 + w * 0.4, b.y0 + h * 0.3, b.x0 + w * 0.62, b.y0 + h * 0.5);
	ctx.moveTo(b.x0 + w * 0.35, b.y0 + h * 0.7);
	ctx.quadraticCurveTo(b.x0 + w * 0.6, b.y0 + h * 0.82, b.x1 - 14, b.y0 + h * 0.62);
	ctx.stroke();
	ctx.fillStyle = '#5b5f66';
	for (const nx of [b.x0 + 7, b.x1 - 7]) {
		ctx.beginPath();
		ctx.arc(nx, b.y0 + h / 2, 1.8, 0, TAU);
		ctx.fill();
	}
}

/**
 * A big faint tree in the background with a branch reaching over a smasher,
 * so its chain has something to hang from.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Obstacle} ob
 */
function drawHangTree(ctx, ob) {
	const cx = (ob.x0 + ob.x1) / 2;
	const trunkX = ob.x0 - 70;
	const branchY = ob.y - SMASHER_BRANCH;
	// Pale, solid colours (not transparency) keep it faint without the
	// overlapping shapes showing through each other.
	ctx.save();
	ctx.fillStyle = '#c3b6a6';
	// Trunk, flaring a little at the foot.
	ctx.beginPath();
	ctx.moveTo(trunkX - 14, ob.y + 2);
	ctx.lineTo(trunkX - 9, branchY - 40);
	ctx.lineTo(trunkX + 9, branchY - 40);
	ctx.lineTo(trunkX + 14, ob.y + 2);
	ctx.closePath();
	ctx.fill();
	// The branch, out over the smasher.
	ctx.strokeStyle = '#c3b6a6';
	ctx.lineCap = 'round';
	ctx.lineWidth = 11;
	ctx.beginPath();
	ctx.moveTo(trunkX, branchY + 18);
	ctx.quadraticCurveTo(trunkX + 40, branchY - 2, cx + 34, branchY);
	ctx.stroke();
	ctx.lineCap = 'butt';
	// Leafy clumps over the top of the trunk and along the branch.
	ctx.fillStyle = '#b4d4ab';
	ctx.beginPath();
	for (const [dx, dy, r] of [
		[0, -70, 46],
		[-34, -44, 34],
		[30, -48, 34],
		[cx + 40 - trunkX, -14, 28],
		[cx - trunkX - 6, -26, 24],
	]) {
		const ax = trunkX + /** @type {number} */ (dx);
		const ay = branchY + /** @type {number} */ (dy);
		ctx.moveTo(ax + /** @type {number} */ (r), ay);
		ctx.arc(ax, ay, /** @type {number} */ (r), 0, TAU);
	}
	ctx.fill();
	ctx.restore();
}

/**
 * A pine standing on ground `base`, `h` tall.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} c
 * @param {number} base
 * @param {number} h
 * @param {number} shake
 * @param {boolean} searched
 */
function drawTree(ctx, c, base, h, shake, searched) {
	ctx.fillStyle = '#8a5a34';
	ctx.fillRect(c - TREE_TRUNK_HW, base - h * 0.34, TREE_TRUNK_HW * 2, h * 0.34 + 2);
	const tiers = [
		[0.3, 0.64, 0.2],
		[0.55, 0.86, 0.16],
		[0.78, 1.04, 0.1],
	];
	for (const [lo, hi, hw] of tiers) {
		const l = /** @type {number} */ (lo);
		const u = /** @type {number} */ (hi);
		const wdt = /** @type {number} */ (hw);
		const sway = shake * u;
		ctx.fillStyle = searched ? '#5eae69' : '#3e9a4f';
		ctx.strokeStyle = '#2d7a3b';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(c + sway, base - h * u);
		ctx.lineTo(c + sway + h * wdt, base - h * l);
		ctx.lineTo(c + sway - h * wdt, base - h * l);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Obstacle} ob
 * @param {number} t Race time (hazard phase).
 * @param {number} now Animation clock.
 */
function drawObstacle(ctx, ob, t, now) {
	switch (ob.kind) {
		case 'spikes': {
			const n = Math.max(1, Math.round((ob.x1 - ob.x0) / 18));
			const w = (ob.x1 - ob.x0) / n;
			ctx.fillStyle = '#a9b1bc';
			ctx.strokeStyle = '#6c7480';
			ctx.lineWidth = 1.5;
			for (let i = 0; i < n; i++) {
				const x = ob.x0 + i * w;
				ctx.beginPath();
				ctx.moveTo(x, ob.y + 2);
				ctx.lineTo(x + w / 2, ob.y - SPIKE_H);
				ctx.lineTo(x + w, ob.y + 2);
				ctx.closePath();
				ctx.fill();
				ctx.stroke();
				ctx.fillStyle = '#e8edf2';
				ctx.beginPath();
				ctx.moveTo(x + w / 2, ob.y - SPIKE_H);
				ctx.lineTo(x + w / 2 + 2, ob.y - 4);
				ctx.lineTo(x + w / 2 - 2, ob.y - 4);
				ctx.fill();
				ctx.fillStyle = '#a9b1bc';
			}
			break;
		}
		case 'fire': {
			const fh = flameHeight(ob, t);
			const n = Math.max(2, Math.round((ob.x1 - ob.x0 - 20) / 22));
			for (let i = 0; i < n; i++) {
				const x = ob.x0 + 16 + ((ob.x1 - ob.x0 - 32) * (i + 0.5)) / n;
				const h = fh * (0.75 + 0.25 * Math.sin(now / 90 + i * 1.7));
				flame(ctx, x, ob.y + 14, 13, h + 14, '#ff8a1f');
				flame(ctx, x, ob.y + 14, 8, h * 0.6 + 10, '#ffd34a');
			}
			break;
		}
		case 'water':
			break;
		case 'smasher': {
			const lift = smasherLift(ob, t);
			const bottomY = ob.y - lift;
			const topY = bottomY - SMASHER_BLOCK_H;
			const cx = (ob.x0 + ob.x1) / 2;
			// Warning shadow grows as the block comes down.
			ctx.fillStyle = `rgba(0,0,0,${0.12 + 0.25 * (1 - lift / 170)})`;
			ctx.beginPath();
			ctx.ellipse(cx, ob.y + 3, (ob.x1 - ob.x0) * 0.55, 6, 0, 0, TAU);
			ctx.fill();
			// Chain up to the branch of the tree behind.
			ctx.strokeStyle = '#6c7480';
			ctx.lineWidth = 3;
			for (let y = topY - 6; y > ob.y - SMASHER_BRANCH + 2; y -= 12) {
				ctx.beginPath();
				ctx.ellipse(cx, y, 3, 6, 0, 0, TAU);
				ctx.stroke();
			}
			// Stone block, spiky all the way round — no standing on this one.
			const w = ob.x1 - ob.x0;
			ctx.fillStyle = '#5d636c';
			ctx.beginPath();
			spikeRow(ctx, ob.x1 - 5, bottomY - 1, ob.x0 + 5, bottomY - 1, 5, 8); // bottom
			spikeRow(ctx, ob.x0 + 5, topY + 1, ob.x1 - 5, topY + 1, 5, 8, cx); // top
			spikeRow(ctx, ob.x0 + 1, bottomY - 5, ob.x0 + 1, topY + 5, 3, 8); // left
			spikeRow(ctx, ob.x1 - 1, topY + 5, ob.x1 - 1, bottomY - 5, 3, 8); // right
			ctx.fill();
			ctx.fillStyle = '#8d939c';
			ctx.strokeStyle = '#5d636c';
			ctx.lineWidth = 3;
			roundRect(ctx, ob.x0, topY, w, SMASHER_BLOCK_H, 6);
			ctx.fill();
			ctx.stroke();
			break;
		}
	}
}

/**
 * Spikes along the edge from (x0, y0) to (x1, y1), pointing out to the left
 * of the direction of travel (so walk a box clockwise for outward spikes).
 * Adds to the current path. A spike whose middle is within 7px of `skipX`
 * on a horizontal edge is left out (where the chain hooks on).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 * @param {number} n
 * @param {number} len
 * @param {number} [skipX]
 */
function spikeRow(ctx, x0, y0, x1, y1, n, len, skipX) {
	const dx = (x1 - x0) / n;
	const dy = (y1 - y0) / n;
	const d = Math.hypot(dx, dy);
	// Outward normal: left of travel in screen coordinates (y down).
	const nx = (dy / d) * len;
	const ny = (-dx / d) * len;
	for (let i = 0; i < n; i++) {
		const ax = x0 + dx * i;
		const ay = y0 + dy * i;
		const mx = ax + dx / 2;
		if (skipX !== undefined && Math.abs(mx - skipX) < 7) continue;
		ctx.moveTo(ax, ay);
		ctx.lineTo(mx + nx, ay + dy / 2 + ny);
		ctx.lineTo(ax + dx, ay + dy);
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} base
 * @param {number} hw
 * @param {number} h
 * @param {string} color
 */
function flame(ctx, x, base, hw, h, color) {
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.moveTo(x - hw, base);
	ctx.quadraticCurveTo(x - hw, base - h * 0.6, x, base - h);
	ctx.quadraticCurveTo(x + hw, base - h * 0.6, x + hw, base);
	ctx.closePath();
	ctx.fill();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
function roundRect(ctx, x, y, w, h, r) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.arcTo(x + w, y, x + w, y + h, r);
	ctx.arcTo(x + w, y + h, x, y + h, r);
	ctx.arcTo(x, y + h, x, y, r);
	ctx.arcTo(x, y, x + w, y, r);
	ctx.closePath();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawStartFinish(ctx, state) {
	// Start line.
	ctx.fillStyle = 'rgba(255,255,255,.85)';
	ctx.fillRect(START_X + 30, groundAt(state.course, START_X + 30) - 1, 6, 12);
	// Finish: two poles and a chequered banner, on whatever level the course ends.
	const fx = state.course.finishX;
	const FY = segAt(state.course, fx + 50).y0;
	ctx.fillStyle = '#7a5134';
	ctx.fillRect(fx - 4, FY - 150, 6, 152);
	ctx.fillRect(fx + 96, FY - 150, 6, 152);
	const sq = 10;
	for (let r = 0; r < 3; r++) {
		for (let c = 0; c < 10; c++) {
			ctx.fillStyle = (r + c) % 2 ? '#222' : '#fff';
			ctx.fillRect(fx + 2 + c * sq, FY - 150 + r * sq, sq, sq);
		}
	}
	ctx.fillStyle = '#fff';
	ctx.fillRect(fx - 2, FY - 1, 104, 10);
	ctx.fillStyle = '#222';
	for (let c = 0; c < 10; c += 2) ctx.fillRect(fx + c * sq, FY - 1, sq, 5);
}

/**
 * Hiding places: bushes here (trees are drawn with the blocks). Any unsearched
 * hiding place in reach of the player gets a bouncing "tap me".
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} x0
 * @param {number} x1
 */
function drawSpots(ctx, state, x0, x1) {
	const me = state.runners[0];
	state.course.spots.forEach((s, i) => {
		if (s.x < x0 - 60 || s.x > x1 + 60 || s.kind === 'open') return;
		const searched = state.contest.searched[i] ?? false;
		if (s.kind === 'bush') {
			const rustle = state.rustle[i] ?? 0;
			const shake = rustle > 0 ? Math.sin(rustle / 25) * 4 : 0;
			const bx = s.x + shake;
			drawBush(ctx, bx, s.y, searched);
			if (!searched) {
				ctx.fillStyle = '#e8546b';
				for (const [dx, dy] of [
					[-14, -30],
					[10, -36],
					[22, -16],
					[-26, -14],
				]) {
					ctx.beginPath();
					ctx.arc(
						bx + /** @type {number} */ (dx),
						s.y + /** @type {number} */ (dy),
						3,
						0,
						TAU,
					);
					ctx.fill();
				}
			}
		}
		if (
			!searched &&
			me &&
			state.mode === 'race' &&
			state.contest.carrot.at !== 'held' &&
			canSearch(state, 0, i)
		) {
			tapMe(ctx, s.x, s.y - (s.kind === 'tree' ? s.h + 18 : 62), state.clock);
		}
	});
}

/** Bush lumps as [dx, dy above ground, radius]; overlapping so there are no gaps. */
const BUSH_LUMPS = [
	[-24, 14, 15],
	[24, 14, 15],
	[-10, 22, 19],
	[12, 22, 19],
	[0, 30, 20],
];

/**
 * One solid bush: stroke every lump fat first, then fill them all on top, so
 * only the outside edge keeps an outline. Clipped flat where it meets the grass.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} bx
 * @param {number} gy Ground height under the bush.
 * @param {boolean} searched
 */
function drawBush(ctx, bx, gy, searched) {
	ctx.save();
	ctx.beginPath();
	ctx.rect(bx - 60, gy - 80, 120, 82);
	ctx.clip();
	ctx.beginPath();
	for (const [dx, dy, r] of BUSH_LUMPS) {
		const x = bx + /** @type {number} */ (dx);
		const y = gy - /** @type {number} */ (dy);
		ctx.moveTo(x + /** @type {number} */ (r), y);
		ctx.arc(x, y, /** @type {number} */ (r), 0, TAU);
	}
	ctx.strokeStyle = searched ? '#6e9e55' : '#2f7d34';
	ctx.lineWidth = 5;
	ctx.stroke();
	ctx.fillStyle = searched ? '#8cbf6e' : '#4caf50';
	ctx.fill();
	// A soft highlight on the top lump.
	ctx.fillStyle = searched ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.16)';
	ctx.beginPath();
	ctx.ellipse(bx - 6, gy - 38, 9, 5, -0.4, 0, TAU);
	ctx.fill();
	ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} now
 */
function tapMe(ctx, x, y, now) {
	const b = Math.sin(now / 160) * 4;
	ctx.fillStyle = 'rgba(255,255,255,.95)';
	ctx.strokeStyle = '#ffb400';
	ctx.lineWidth = 2;
	roundRect(ctx, x - 22, y - 16 + b, 44, 22, 11);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = '#3a2f2a';
	ctx.font = '800 12px ui-rounded, system-ui, sans-serif';
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillText('tap!', x, y - 5 + b);
}

/**
 * The player's dotted jump preview while charging.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawPrediction(ctx, state) {
	const me = state.runners[0];
	if (!me || !me.charge || state.mode !== 'race') return;
	const p = predict(state.course, me.x, me.y, me.charge.c, me.charge.dir, state.t, 4);
	const bad = p.end && !p.end.ok;
	ctx.fillStyle = me.charge.cancel
		? 'rgba(120,120,120,.5)'
		: bad
			? 'rgba(220,60,60,.75)'
			: 'rgba(255,255,255,.95)';
	for (const pt of p.pts) {
		ctx.beginPath();
		ctx.arc(pt.x, pt.y - BUNNY_H / 2, 3, 0, TAU);
		ctx.fill();
	}
	if (p.end && !me.charge.cancel) {
		const e = p.end;
		if (e.ok) {
			ctx.strokeStyle = '#3fbf5f';
			ctx.lineWidth = 3;
			ctx.beginPath();
			ctx.ellipse(e.x, e.y + 2, 16, 5, 0, 0, TAU);
			ctx.stroke();
		} else {
			ctx.strokeStyle = '#e04646';
			ctx.lineWidth = 4;
			const y = e.y - BUNNY_H / 2;
			ctx.beginPath();
			ctx.moveTo(e.x - 8, y - 8);
			ctx.lineTo(e.x + 8, y + 8);
			ctx.moveTo(e.x + 8, y - 8);
			ctx.lineTo(e.x - 8, y + 8);
			ctx.stroke();
		}
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {Runner} r
 */
function drawRunner(ctx, state, r) {
	if (r.invulnMs > 0 && Math.floor(r.invulnMs / 90) % 2 === 0) return;
	// A friend whose connection dropped stays on the track, faded, until they're back.
	ctx.globalAlpha = r.stale ? 0.4 : 1;
	// Shadow on whatever is underneath (none over a pit).
	const under = floorBelow(state.course, r.x, r.y);
	if (under !== Infinity) {
		const lift = Math.max(0, under - r.y);
		ctx.fillStyle = `rgba(0,0,0,${0.18 * Math.max(0.3, 1 - lift / 200)})`;
		ctx.beginPath();
		ctx.ellipse(r.x, under + 2, 16 * Math.max(0.5, 1 - lift / 300), 4, 0, 0, TAU);
		ctx.fill();
	}
	const crouch = r.charge ? 0.3 + r.charge.c * 0.7 : r.landMs > 0 ? r.landMs / 140 : 0;
	drawBunny(ctx, r.x, r.y + FOOT_SINK, r.look, {
		facing: r.facing,
		crouch,
		vy: r.vy,
		air: !r.grounded,
		hurt: r.hurtMs > 0,
		t: state.clock + r.id * 500,
	});
	// Name tag.
	const tagY = r.y - tagLift(r.id);
	const label = r.name;
	ctx.font = '800 11px ui-rounded, system-ui, sans-serif';
	const w = ctx.measureText(label).width + 12;
	ctx.fillStyle = r.id === 0 ? 'rgba(255,255,255,.92)' : 'rgba(40,40,60,.7)';
	roundRect(ctx, r.x - w / 2, tagY - 9, w, 17, 8);
	ctx.fill();
	ctx.fillStyle = r.id === 0 ? '#3a2f2a' : '#fff';
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillText(label, r.x, tagY);
	ctx.globalAlpha = 1;
}

/**
 * Height of a runner's name tag above its feet. Other runners' float higher so
 * the two never overlap when they're side by side.
 *
 * @param {number} id
 */
function tagLift(id) {
	return BUNNY_TALL + (id === 0 ? 10 : 28);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawCarrotInWorld(ctx, state) {
	const pos = carrotPos(state);
	if (!pos) return;
	const bob = Math.sin(state.clock / 200) * 3;
	const at = state.contest.carrot.at;
	if (at === 'ground' || at === 'hidden') {
		glow(ctx, pos.x, pos.y - 18, state.clock, 1.3);
		drawCarrot(ctx, pos.x, pos.y - 16 + bob, -0.6, 1.35);
		sparkles(ctx, pos.x, pos.y - 18 + bob, state.clock, 1.3);
		const me = state.runners[0];
		const reach =
			at === 'ground'
				? me && Math.abs(me.x - pos.x) <= REACH && Math.abs(me.y - pos.y) <= 90
				: me && canSearch(state, 0, state.course.carrotSpot);
		if (reach && state.mode === 'race') tapMe(ctx, pos.x, pos.y - 56, state.clock);
	} else {
		// Held high over the name tag so everyone can see who's got it.
		const lift = tagLift(state.contest.carrot.holder) + 32;
		const y = pos.y - lift + bob;
		glow(ctx, pos.x, y, state.clock, 0.9);
		drawCarrot(ctx, pos.x, y, 0.2, 1.15);
		sparkles(ctx, pos.x, y, state.clock, 1);
	}
}

/**
 * A soft golden halo that breathes.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} now
 * @param {number} s Size.
 */
function glow(ctx, x, y, now, s) {
	const r = (38 + Math.sin(now / 260) * 5) * s;
	const g = ctx.createRadialGradient(x, y, 2, x, y, r);
	g.addColorStop(0, 'rgba(255,236,130,.95)');
	g.addColorStop(0.45, 'rgba(255,210,60,.45)');
	g.addColorStop(1, 'rgba(255,200,40,0)');
	ctx.fillStyle = g;
	ctx.beginPath();
	ctx.arc(x, y, r, 0, TAU);
	ctx.fill();
}

/**
 * Twinkling four-point stars around the carrot.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} now
 * @param {number} s Size.
 */
function sparkles(ctx, x, y, now, s) {
	ctx.fillStyle = '#fffbe0';
	for (let i = 0; i < 4; i++) {
		const t = now / 700 + i * 1.7;
		const tw = Math.max(0, Math.sin(t * 2.3));
		if (tw <= 0.05) continue;
		const a = i * 1.9 + Math.floor(t / Math.PI) * 0.8;
		const d = (18 + (i % 2) * 8) * s;
		const r = (2 + tw * 5) * s;
		const sx = x + Math.cos(a) * d;
		const sy = y + Math.sin(a) * d;
		ctx.beginPath();
		ctx.moveTo(sx, sy - r);
		ctx.quadraticCurveTo(sx, sy, sx + r, sy);
		ctx.quadraticCurveTo(sx, sy, sx, sy + r);
		ctx.quadraticCurveTo(sx, sy, sx - r, sy);
		ctx.quadraticCurveTo(sx, sy, sx, sy - r);
		ctx.fill();
	}
}

/**
 * The golden carrot, centred at (x, y), pointing down when `rot` is 0: a
 * solid gold root with a metal shine down one side, under fresh green leaves.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} rot
 * @param {number} s
 */
export function drawCarrot(ctx, x, y, rot, s) {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(rot);
	ctx.scale(s, s);
	const leaf = ctx.createLinearGradient(-6, -30, 6, -12);
	leaf.addColorStop(0, '#7fd66a');
	leaf.addColorStop(1, '#3a9a3e');
	ctx.fillStyle = leaf;
	ctx.strokeStyle = '#2c7a30';
	ctx.lineWidth = 1.2;
	for (const a of [-0.5, 0, 0.5]) {
		ctx.save();
		ctx.translate(0, -12);
		ctx.rotate(a);
		ctx.beginPath();
		ctx.ellipse(0, -8, 3.5, 9, 0, 0, TAU);
		ctx.fill();
		ctx.stroke();
		ctx.restore();
	}
	const g = ctx.createLinearGradient(-9, 0, 9, 0);
	g.addColorStop(0, '#b8860b');
	g.addColorStop(0.2, '#ffd700');
	g.addColorStop(0.38, '#fffbd0');
	g.addColorStop(0.55, '#ffd700');
	g.addColorStop(0.85, '#e0a800');
	g.addColorStop(1, '#a87400');
	ctx.fillStyle = g;
	ctx.strokeStyle = '#8a6000';
	ctx.lineWidth = 1.6;
	ctx.beginPath();
	ctx.moveTo(-9, -12);
	ctx.quadraticCurveTo(0, -16, 9, -12);
	ctx.lineTo(0, 18);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.strokeStyle = 'rgba(138,96,0,.6)';
	ctx.lineWidth = 1.2;
	ctx.beginPath();
	ctx.moveTo(-5, -4);
	ctx.lineTo(2, -3);
	ctx.moveTo(-2, 5);
	ctx.lineTo(3, 6);
	ctx.stroke();
	ctx.fillStyle = '#fff';
	ctx.beginPath();
	ctx.ellipse(-3.5, -7, 1.4, 3.2, 0.25, 0, TAU);
	ctx.fill();
	ctx.restore();
}

/**
 * Screen-space progress strip: course, bushes, finish, runners, carrot.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} cw Canvas width in device px.
 * @param {number} k World → device scale.
 */
function drawProgress(ctx, state, cw, k) {
	if (state.mode === 'station') return;
	const u = Math.min(1.6, Math.max(0.8, k));
	const pad = 18 * u;
	const y = 14 * u;
	const w = cw - pad * 2;
	const len = state.course.finishX;
	const px = (/** @type {number} */ x) => pad + (Math.max(0, Math.min(len, x)) / len) * w;
	ctx.fillStyle = 'rgba(255,255,255,.7)';
	roundRect(ctx, pad - 6 * u, y - 5 * u, w + 12 * u, 10 * u, 5 * u);
	ctx.fill();
	ctx.fillStyle = 'rgba(80,80,90,.35)';
	for (const ob of state.course.obstacles) {
		ctx.fillRect(px(ob.x0), y - 2 * u, Math.max(2, px(ob.x1) - px(ob.x0)), 4 * u);
	}
	state.course.spots.forEach((s, i) => {
		if (s.kind === 'open') return;
		ctx.fillStyle = state.contest.searched[i] ? '#aab9a2' : '#4caf50';
		ctx.beginPath();
		ctx.arc(px(s.x), y, 3.5 * u, 0, TAU);
		ctx.fill();
	});
	ctx.font = `${12 * u}px system-ui, sans-serif`;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillText('🏁', px(len), y);
	for (let i = state.runners.length - 1; i >= 0; i--) {
		const r = /** @type {Runner} */ (state.runners[i]);
		ctx.fillStyle = RABBITS[r.look.type].fur;
		ctx.strokeStyle = i === 0 ? '#ff7a1a' : '#333';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(px(r.x), y, 6 * u, 0, TAU);
		ctx.fill();
		ctx.stroke();
	}
	const pos = state.contest.carrot.at === 'hidden' ? null : carrotPos(state);
	if (pos) drawCarrot(ctx, px(pos.x), y + 14 * u, 0, 0.45 * u);
}
