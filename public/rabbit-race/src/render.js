/**
 * All canvas drawing. Pure read of the state — no mutation besides the ctx.
 * The camera transform maps world → canvas; the course is drawn in world
 * coordinates, then the progress strip on top in screen space.
 */

import { BUNNY_TALL, drawBunny, RABBITS } from './bunny.js';
import { carrotPos } from './carrot.js';
import {
	BUNNY_H,
	GROUND_Y,
	REACH,
	SMASHER_BLOCK_H,
	SPIKE_H,
	START_X,
	TREE_TRUNK_HW,
} from './constants.js';
import { flameHeight, pitAt, smasherLift } from './course.js';
import { predict } from './physics.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Runner} Runner */
/** @typedef {import('./course.js').Obstacle} Obstacle */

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
	drawGround(ctx, state, x0, x1, bottom);
	drawStartFinish(ctx, state);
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
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} x0
 * @param {number} x1
 * @param {number} bottom
 */
function drawGround(ctx, state, x0, x1, bottom) {
	const pits = state.course.obstacles.filter((o) => o.kind === 'fire' || o.kind === 'water');
	// Solid ground between pits.
	let from = Math.max(0, x0 - 4);
	const segs = [];
	for (const p of pits) {
		if (p.x1 < from) continue;
		if (p.x0 > x1 + 4) break;
		segs.push([from, p.x0]);
		from = p.x1;
	}
	segs.push([from, x1 + 4]);

	for (const p of pits) {
		if (p.x1 < x0 - 4 || p.x0 > x1 + 4) continue;
		drawPit(ctx, p, state.clock, bottom);
	}
	for (const [a, b] of segs) {
		const sa = /** @type {number} */ (a);
		const sb = /** @type {number} */ (b);
		if (sb <= sa) continue;
		ctx.fillStyle = '#c99a63';
		ctx.fillRect(sa, GROUND_Y, sb - sa, bottom - GROUND_Y + 2);
		ctx.fillStyle = '#b3854f';
		for (let x = Math.ceil(sa / 46) * 46; x < sb - 6; x += 46) {
			ctx.beginPath();
			ctx.ellipse(x + 10, GROUND_Y + 34 + ((x * 7) % 40), 5, 3, 0, 0, TAU);
			ctx.fill();
		}
		ctx.fillStyle = '#6cc04a';
		ctx.fillRect(sa, GROUND_Y - 2, sb - sa, 12);
		ctx.fillStyle = '#5aa83c';
		ctx.fillRect(sa, GROUND_Y + 8, sb - sa, 3);
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Obstacle} p
 * @param {number} now
 * @param {number} bottom
 */
function drawPit(ctx, p, now, bottom) {
	const w = p.x1 - p.x0;
	ctx.fillStyle = '#5a3d2a';
	ctx.fillRect(p.x0, GROUND_Y, w, bottom - GROUND_Y + 2);
	if (p.kind === 'water') {
		const wy = GROUND_Y + 16;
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
		const g = ctx.createLinearGradient(0, GROUND_Y, 0, GROUND_Y + 60);
		g.addColorStop(0, '#5a3d2a');
		g.addColorStop(1, '#ff7a1a');
		ctx.fillStyle = g;
		ctx.fillRect(p.x0, GROUND_Y, w, 62);
		ctx.fillStyle = '#ff7a1a';
		ctx.fillRect(p.x0, GROUND_Y + 60, w, bottom - GROUND_Y - 58);
	}
	// Grassy lips overhang a hair.
	ctx.fillStyle = '#5aa83c';
	ctx.fillRect(p.x0 - 2, GROUND_Y - 2, 6, 12);
	ctx.fillRect(p.x1 - 4, GROUND_Y - 2, 6, 12);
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
				ctx.moveTo(x, GROUND_Y + 2);
				ctx.lineTo(x + w / 2, GROUND_Y - SPIKE_H);
				ctx.lineTo(x + w, GROUND_Y + 2);
				ctx.closePath();
				ctx.fill();
				ctx.stroke();
				ctx.fillStyle = '#e8edf2';
				ctx.beginPath();
				ctx.moveTo(x + w / 2, GROUND_Y - SPIKE_H);
				ctx.lineTo(x + w / 2 + 2, GROUND_Y - 4);
				ctx.lineTo(x + w / 2 - 2, GROUND_Y - 4);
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
				flame(ctx, x, GROUND_Y + 14, 13, h + 14, '#ff8a1f');
				flame(ctx, x, GROUND_Y + 14, 8, h * 0.6 + 10, '#ffd34a');
			}
			break;
		}
		case 'water':
			break;
		case 'tree': {
			const c = (ob.x0 + ob.x1) / 2;
			const h = ob.h;
			ctx.fillStyle = '#8a5a34';
			ctx.fillRect(c - TREE_TRUNK_HW, GROUND_Y - h * 0.34, TREE_TRUNK_HW * 2, h * 0.34 + 2);
			const tiers = [
				[0.3, 0.64, 0.33],
				[0.55, 0.86, 0.24],
				[0.78, 1.04, 0.14],
			];
			for (const [lo, hi, hw] of tiers) {
				const l = /** @type {number} */ (lo);
				const u = /** @type {number} */ (hi);
				const wdt = /** @type {number} */ (hw);
				ctx.fillStyle = '#3e9a4f';
				ctx.strokeStyle = '#2d7a3b';
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.moveTo(c, GROUND_Y - h * u);
				ctx.lineTo(c + h * wdt, GROUND_Y - h * l);
				ctx.lineTo(c - h * wdt, GROUND_Y - h * l);
				ctx.closePath();
				ctx.fill();
				ctx.stroke();
			}
			break;
		}
		case 'smasher': {
			const lift = smasherLift(ob, t);
			const bottomY = GROUND_Y - lift;
			const topY = bottomY - SMASHER_BLOCK_H;
			const cx = (ob.x0 + ob.x1) / 2;
			// Warning shadow grows as the block comes down.
			ctx.fillStyle = `rgba(0,0,0,${0.12 + 0.25 * (1 - lift / 170)})`;
			ctx.beginPath();
			ctx.ellipse(cx, GROUND_Y + 3, (ob.x1 - ob.x0) * 0.55, 6, 0, 0, TAU);
			ctx.fill();
			// Chain up off the top of the screen.
			ctx.strokeStyle = '#6c7480';
			ctx.lineWidth = 3;
			for (let y = topY - 6; y > topY - 900; y -= 12) {
				ctx.beginPath();
				ctx.ellipse(cx, y, 3, 6, 0, 0, TAU);
				ctx.stroke();
			}
			// Stone block with a row of teeth along its bottom edge.
			ctx.fillStyle = '#8d939c';
			ctx.strokeStyle = '#5d636c';
			ctx.lineWidth = 3;
			roundRect(ctx, ob.x0, topY, ob.x1 - ob.x0, SMASHER_BLOCK_H, 6);
			ctx.fill();
			ctx.stroke();
			// Evenly spaced across the block, inset from the rounded corners.
			ctx.fillStyle = '#5d636c';
			const teeth = 5;
			const inset = 5;
			const tw = (ob.x1 - ob.x0 - inset * 2) / teeth;
			ctx.beginPath();
			for (let i = 0; i < teeth; i++) {
				const x = ob.x0 + inset + i * tw;
				ctx.moveTo(x, bottomY - 1);
				ctx.lineTo(x + tw / 2, bottomY + 7);
				ctx.lineTo(x + tw, bottomY - 1);
			}
			ctx.fill();
			break;
		}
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
	ctx.fillRect(START_X + 30, GROUND_Y - 1, 6, 12);
	// Finish: two poles and a chequered banner.
	const fx = state.course.finishX;
	ctx.fillStyle = '#7a5134';
	ctx.fillRect(fx - 4, GROUND_Y - 150, 6, 152);
	ctx.fillRect(fx + 96, GROUND_Y - 150, 6, 152);
	const sq = 10;
	for (let r = 0; r < 3; r++) {
		for (let c = 0; c < 10; c++) {
			ctx.fillStyle = (r + c) % 2 ? '#222' : '#fff';
			ctx.fillRect(fx + 2 + c * sq, GROUND_Y - 150 + r * sq, sq, sq);
		}
	}
	ctx.fillStyle = '#fff';
	ctx.fillRect(fx - 2, GROUND_Y - 1, 104, 10);
	ctx.fillStyle = '#222';
	for (let c = 0; c < 10; c += 2) ctx.fillRect(fx + c * sq, GROUND_Y - 1, sq, 5);
}

/**
 * Hiding bushes. The one in reach of the player gets a bouncing "tap me".
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} x0
 * @param {number} x1
 */
function drawSpots(ctx, state, x0, x1) {
	const me = state.runners[0];
	state.course.spots.forEach((sx, i) => {
		if (sx < x0 - 60 || sx > x1 + 60) return;
		const searched = state.contest.searched[i] ?? false;
		const rustle = state.rustle[i] ?? 0;
		const shake = rustle > 0 ? Math.sin(rustle / 25) * 4 : 0;
		const bx = sx + shake;
		drawBush(ctx, bx, searched);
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
					GROUND_Y + /** @type {number} */ (dy),
					3,
					0,
					TAU,
				);
				ctx.fill();
			}
		}
		if (
			!searched &&
			me &&
			state.mode === 'race' &&
			state.contest.carrot.at !== 'held' &&
			Math.abs(me.x - sx) <= REACH
		) {
			tapMe(ctx, sx, GROUND_Y - 62, state.clock);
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
 * @param {boolean} searched
 */
function drawBush(ctx, bx, searched) {
	ctx.save();
	ctx.beginPath();
	ctx.rect(bx - 60, GROUND_Y - 80, 120, 82);
	ctx.clip();
	ctx.beginPath();
	for (const [dx, dy, r] of BUSH_LUMPS) {
		const x = bx + /** @type {number} */ (dx);
		const y = GROUND_Y - /** @type {number} */ (dy);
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
	ctx.ellipse(bx - 6, GROUND_Y - 38, 9, 5, -0.4, 0, TAU);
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
	const p = predict(state.course, me.x, me.charge.c, me.charge.dir, state.t, 4);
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
			ctx.ellipse(e.x, GROUND_Y + 2, 16, 5, 0, 0, TAU);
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
	// Ground shadow (none over a pit).
	if (!pitAt(state.course, r.x)) {
		const lift = Math.max(0, GROUND_Y - r.y);
		ctx.fillStyle = `rgba(0,0,0,${0.18 * Math.max(0.3, 1 - lift / 200)})`;
		ctx.beginPath();
		ctx.ellipse(r.x, GROUND_Y + 2, 16 * Math.max(0.5, 1 - lift / 300), 4, 0, 0, TAU);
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
	if (state.contest.carrot.at === 'ground') {
		glow(ctx, pos.x, pos.y - 14);
		drawCarrot(ctx, pos.x, pos.y - 12 + bob, -0.6, 1);
		const me = state.runners[0];
		if (me && state.mode === 'race' && Math.abs(me.x - pos.x) <= REACH) {
			tapMe(ctx, pos.x, pos.y - 46, state.clock);
		}
	} else {
		// Held high over the name tag so everyone can see who's got it.
		const lift = tagLift(state.contest.carrot.holder) + 26;
		drawCarrot(ctx, pos.x, pos.y - lift + bob, 0.2, 0.9);
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 */
function glow(ctx, x, y) {
	const g = ctx.createRadialGradient(x, y, 2, x, y, 34);
	g.addColorStop(0, 'rgba(255,230,120,.8)');
	g.addColorStop(1, 'rgba(255,230,120,0)');
	ctx.fillStyle = g;
	ctx.beginPath();
	ctx.arc(x, y, 34, 0, TAU);
	ctx.fill();
}

/**
 * The golden carrot, centred at (x, y), pointing down when `rot` is 0.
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
	ctx.fillStyle = '#4caf50';
	for (const a of [-0.5, 0, 0.5]) {
		ctx.save();
		ctx.translate(0, -12);
		ctx.rotate(a);
		ctx.beginPath();
		ctx.ellipse(0, -8, 3.5, 9, 0, 0, TAU);
		ctx.fill();
		ctx.restore();
	}
	const g = ctx.createLinearGradient(-8, 0, 8, 0);
	g.addColorStop(0, '#ffe680');
	g.addColorStop(0.5, '#ffc928');
	g.addColorStop(1, '#e09a00');
	ctx.fillStyle = g;
	ctx.strokeStyle = '#b87800';
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.moveTo(-9, -12);
	ctx.quadraticCurveTo(0, -16, 9, -12);
	ctx.lineTo(0, 18);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.strokeStyle = 'rgba(184,120,0,.7)';
	ctx.beginPath();
	ctx.moveTo(-5, -4);
	ctx.lineTo(1, -3);
	ctx.moveTo(-2, 5);
	ctx.lineTo(3, 6);
	ctx.stroke();
	ctx.fillStyle = '#fff';
	ctx.beginPath();
	ctx.arc(-4, -8, 1.6, 0, TAU);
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
	state.course.spots.forEach((sx, i) => {
		ctx.fillStyle = state.contest.searched[i] ? '#aab9a2' : '#4caf50';
		ctx.beginPath();
		ctx.arc(px(sx), y, 3.5 * u, 0, TAU);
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
	const pos = carrotPos(state);
	if (pos) drawCarrot(ctx, px(pos.x), y + 14 * u, 0, 0.45 * u);
}
