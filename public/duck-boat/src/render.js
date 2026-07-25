/**
 * Main-canvas rendering: meadow, canals + currents, depth-sorted entities
 * (trees, dock huts + critters, the duck), water effects, marker bubbles and
 * off-screen arrows.
 */

import { CANAL_HW, HUT_TINTS } from './constants.js';
import { drawCritter } from './critters.js';
import { parcelValue } from './state.js';
import { dist2, projX, projY, roundRect, TAU } from './util.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').World} World */
/** @typedef {import('./state.js').Dock} Dock */
/** @typedef {import('./state.js').Tree} Tree */
/** @typedef {import('./state.js').Parcel} Parcel */

/**
 * World point → screen point (camera-relative, CSS px).
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {{ x: number, y: number }}
 */
function screenOf(state, x, y) {
	return {
		x: projX(x, y) - state.cam.x + state.view.w / 2,
		y: projY(x, y) - state.cam.y + state.view.h * 0.55,
	};
}

/**
 * Draw the canal network (banks, water, current highways with animated
 * chevrons) and the dock pads, all in sheared world space.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {World} world
 * @param {number} t Seconds.
 */
function canalPass(ctx, state, world, t) {
	ctx.save();
	ctx.translate(state.view.w / 2 - state.cam.x, state.view.h * 0.55 - state.cam.y);
	ctx.transform(1, 0.5, -1, 0.5, 0, 0);
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';

	ctx.strokeStyle = '#d9c79c';
	ctx.lineWidth = (CANAL_HW + 8) * 2;
	for (const e of world.edges) {
		ctx.beginPath();
		ctx.moveTo(e.a.x, e.a.y);
		ctx.lineTo(e.b.x, e.b.y);
		ctx.stroke();
	}
	ctx.strokeStyle = '#b8a87e';
	ctx.lineWidth = (CANAL_HW + 3) * 2;
	for (const e of world.edges) {
		ctx.beginPath();
		ctx.moveTo(e.a.x, e.a.y);
		ctx.lineTo(e.b.x, e.b.y);
		ctx.stroke();
	}
	ctx.strokeStyle = '#3e9e9b';
	ctx.lineWidth = CANAL_HW * 2;
	for (const e of world.edges) {
		ctx.beginPath();
		ctx.moveTo(e.a.x, e.a.y);
		ctx.lineTo(e.b.x, e.b.y);
		ctx.stroke();
	}
	// highways: darker water + animated chevrons
	ctx.strokeStyle = '#2c8380';
	ctx.lineWidth = CANAL_HW * 2 - 6;
	for (const e of world.edges) {
		if (!e.flowSpeed) continue;
		ctx.beginPath();
		ctx.moveTo(e.a.x, e.a.y);
		ctx.lineTo(e.b.x, e.b.y);
		ctx.stroke();
	}
	ctx.fillStyle = 'rgba(255,255,255,0.5)';
	for (const e of world.edges) {
		if (!e.flowSpeed) continue;
		const dx = (e.b.x - e.a.x) / e.len,
			dy = (e.b.y - e.a.y) / e.len;
		const px = -dy,
			py = dx;
		const spacing = 52;
		const phase = (((t * 66 * e.flowDir) % spacing) + spacing) % spacing;
		for (let d = phase; d < e.len; d += spacing) {
			const cx0 = e.a.x + dx * d,
				cy0 = e.a.y + dy * d;
			const s = e.flowDir;
			ctx.beginPath();
			ctx.moveTo(cx0 + dx * 9 * s, cy0 + dy * 9 * s);
			ctx.lineTo(cx0 - dx * 4 * s + px * 8, cy0 - dy * 4 * s + py * 8);
			ctx.lineTo(cx0 - dx * 4 * s - px * 8, cy0 - dy * 4 * s - py * 8);
			ctx.closePath();
			ctx.fill();
		}
	}
	// dock pads
	for (const d of world.docks) {
		ctx.save();
		ctx.translate(d.padX, d.padY);
		ctx.rotate(d.ang);
		ctx.fillStyle = '#a4703f';
		ctx.fillRect(-20, -13, 40, 26);
		ctx.fillStyle = '#c08a52';
		ctx.fillRect(-20, -13, 40, 22);
		ctx.strokeStyle = 'rgba(96,60,26,0.5)';
		ctx.lineWidth = 1.5;
		for (let i = -12; i <= 12; i += 8) {
			ctx.beginPath();
			ctx.moveTo(i, -13);
			ctx.lineTo(i, 9);
			ctx.stroke();
		}
		ctx.restore();
	}
	ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} t
 */
function drawDuck(ctx, state, t) {
	const duck = state.duck;
	const s = screenOf(state, duck.x, duck.y);
	const bob = Math.sin(t * 3.2) * 1.6;
	ctx.save();
	ctx.translate(s.x, s.y + bob);
	const flip = Math.cos(duck.heading) < 0 ? -1 : 1;
	ctx.scale(flip, 1);
	ctx.fillStyle = '#ffd166';
	ctx.beginPath();
	ctx.ellipse(0, 0, 15, 10, 0, 0, TAU);
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(-13, -2);
	ctx.quadraticCurveTo(-21, -8, -14, -9);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = '#f3b73f';
	ctx.beginPath();
	ctx.ellipse(-2, 0, 8, 5.5, -0.25, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#ffd166';
	ctx.beginPath();
	ctx.arc(10, -12, 7.5, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#f08a24';
	ctx.beginPath();
	ctx.moveTo(16, -13);
	ctx.lineTo(24, -10.5);
	ctx.lineTo(16, -8.5);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = '#2e342b';
	ctx.beginPath();
	ctx.arc(11.5, -13.5, 1.6, 0, TAU);
	ctx.fill();
	ctx.restore();
	// carried parcels show in the HUD chip, not stacked over the duck
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {Tree} o
 * @param {number} t
 */
function drawTree(ctx, state, o, t) {
	const s = screenOf(state, o.x, o.y);
	const k = o.size;
	ctx.fillStyle = 'rgba(46,52,43,0.15)';
	ctx.beginPath();
	ctx.ellipse(s.x, s.y + 2, 16 * k, 6 * k, 0, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#8a6a44';
	ctx.fillRect(s.x - 2 * k, s.y - 14 * k, 4 * k, 14 * k);
	const sway = Math.sin(t * 1.2 + o.x) * 1.2;
	ctx.fillStyle = o.tint;
	ctx.beginPath();
	ctx.arc(s.x + sway, s.y - 26 * k, 13 * k, 0, TAU);
	ctx.fill();
	ctx.beginPath();
	ctx.arc(s.x - 8 * k + sway, s.y - 18 * k, 9 * k, 0, TAU);
	ctx.fill();
	ctx.beginPath();
	ctx.arc(s.x + 8 * k + sway, s.y - 18 * k, 9 * k, 0, TAU);
	ctx.fill();
	ctx.fillStyle = 'rgba(255,255,255,0.18)';
	ctx.beginPath();
	ctx.arc(s.x - 4 * k + sway, s.y - 30 * k, 5 * k, 0, TAU);
	ctx.fill();
}

/**
 * A dock: little hut on the bank with its resident critter waiting outside.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {Dock} d
 * @param {number} t
 */
function drawDock(ctx, state, d, t) {
	const post = screenOf(state, d.padX, d.padY);
	// mooring post + pennant
	ctx.fillStyle = '#8a6a44';
	ctx.fillRect(post.x - 2, post.y - 20, 4, 20);
	ctx.fillStyle = '#c0392b';
	ctx.beginPath();
	ctx.moveTo(post.x + 2, post.y - 20);
	ctx.lineTo(post.x + 13, post.y - 17 + Math.sin(t * 2 + d.id) * 1.4);
	ctx.lineTo(post.x + 2, post.y - 13);
	ctx.closePath();
	ctx.fill();

	// hut set back on the grass
	const s = screenOf(state, d.hx, d.hy);
	const tint = /** @type {string} */ (HUT_TINTS[d.id % HUT_TINTS.length]);
	ctx.save();
	ctx.translate(s.x, s.y);
	ctx.fillStyle = 'rgba(46,52,43,0.15)';
	ctx.beginPath();
	ctx.ellipse(0, 3, 22, 7, 0, 0, TAU);
	ctx.fill();
	ctx.fillStyle = tint;
	ctx.fillRect(-15, -24, 30, 24);
	ctx.fillStyle = 'rgba(0,0,0,0.12)';
	ctx.fillRect(6, -24, 9, 24);
	ctx.fillStyle = '#b0533c';
	ctx.beginPath();
	ctx.moveTo(-19, -24);
	ctx.lineTo(0, -39);
	ctx.lineTo(19, -24);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = '#6b4a2b';
	ctx.fillRect(-5, -11, 9, 11);
	ctx.fillStyle = '#fff3c9';
	ctx.fillRect(-12, -19, 6, 6);
	ctx.restore();

	// resident critter standing by the water's edge, between hut and post,
	// facing the water and bobbing on the spot
	const cx = (post.x + s.x) / 2,
		cy = (post.y + s.y) / 2 + 8 + Math.sin(t * 3 + d.id) * 1.5;
	const flip = post.x >= s.x ? 1 : -1;
	drawCritter(ctx, d.animal.id, cx, cy, 0.95, flip);
}

/**
 * Ripples + the duck's water shadow.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function waterBits(ctx, state) {
	for (const r of state.ripples) {
		const s = screenOf(state, r.x, r.y);
		ctx.strokeStyle = `rgba(255,255,255,${0.35 * (1 - r.t / 1.1)})`;
		ctx.lineWidth = 2;
		const rr = 6 + r.t * 26;
		ctx.beginPath();
		ctx.ellipse(s.x, s.y, rr, rr / 2, 0, 0, TAU);
		ctx.stroke();
	}
	{
		const s = screenOf(state, state.duck.x, state.duck.y);
		ctx.fillStyle = 'rgba(20,60,58,0.25)';
		ctx.beginPath();
		ctx.ellipse(s.x + 2, s.y + 3, 12, 6, 0, 0, TAU);
		ctx.fill();
	}
}

const BUBBLE_FONT = '600 15px "Noto Color Emoji", ui-rounded, system-ui, sans-serif';

/**
 * A pickup bubble: the gift this critter is mailing, an arrow, then the
 * critter it's addressed to. The item is flavor; the recipient is the half
 * you actually steer by, so it's drawn as the critter itself rather than
 * named.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Parcel} job
 * @param {number} cx Bubble center x.
 * @param {number} bottom Bubble bottom y.
 * @param {boolean} tail Draw the little pointer down at the critter.
 * @returns {number} Height drawn, so bubbles can stack upward.
 */
function drawJobBubble(ctx, job, cx, bottom, tail) {
	const iconR = 9,
		pad = 8,
		gap = 4,
		h = 26;
	ctx.font = BUBBLE_FONT;
	const itemW = ctx.measureText(job.item).width;
	const arrowW = ctx.measureText('→').width;
	const w = pad * 2 + itemW + gap + arrowW + gap + iconR * 2;
	const x = cx - w / 2,
		y = bottom - h;
	ctx.fillStyle = 'rgba(255,248,231,0.96)';
	roundRect(ctx, x, y, w, h, 12);
	ctx.fill();
	if (tail) {
		ctx.beginPath();
		ctx.moveTo(cx - 5, bottom - 1);
		ctx.lineTo(cx + 5, bottom - 1);
		ctx.lineTo(cx, bottom + 6);
		ctx.closePath();
		ctx.fill();
	}
	const my = y + h / 2;
	ctx.textAlign = 'left';
	ctx.textBaseline = 'middle';
	ctx.fillStyle = '#2e342b';
	ctx.fillText(job.item, x + pad, my);
	ctx.fillStyle = 'rgba(46,52,43,0.5)';
	ctx.fillText('→', x + pad + itemW + gap, my);
	const icx = x + pad + itemW + gap + arrowW + gap + iconR;
	ctx.fillStyle = job.color;
	ctx.beginPath();
	ctx.arc(icx, my, iconR, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#fff';
	ctx.beginPath();
	ctx.arc(icx, my, iconR - 1.5, 0, TAU);
	ctx.fill();
	drawCritter(ctx, job.receiver.id, icx, my + iconR * 0.62, iconR / 15.5, 1, false);
	return h;
}

/**
 * Speech-bubble markers over docks with waiting pickups or expected
 * deliveries.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} t
 */
function drawMarkers(ctx, state, t) {
	// group waiting parcels by dock
	/** @type {Map<Dock, Parcel[]>} */
	const byDock = new Map();
	for (const p of state.parcels) {
		if (p.state === 'waiting') {
			if (!byDock.has(p.from)) byDock.set(p.from, []);
			/** @type {Parcel[]} */ (byDock.get(p.from)).push(p);
		} else if (p.state === 'carried') {
			if (!byDock.has(p.to)) byDock.set(p.to, []);
			/** @type {Parcel[]} */ (byDock.get(p.to)).push(p);
		}
	}
	for (const [dock, list] of byDock) {
		const carried = list.filter((p) => p.state === 'carried');
		// float the bubble above the critter (who stands by the hut), not the water
		const s = screenOf(state, dock.hx, dock.hy);
		const bob = Math.sin(t * 3 + dock.hx) * 2.5;
		let bottom = s.y - 34 + bob;
		if (carried.length) {
			// a drop-off: this critter is the recipient, so just show what they're
			// waiting on
			const label =
				carried
					.slice(0, 3)
					.map((p) => p.item)
					.join('') +
				(carried.length > 3 ? '…' : '') +
				'📥';
			ctx.font = BUBBLE_FONT;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			const wpx = ctx.measureText(label).width + 16;
			const y0 = bottom - 24;
			ctx.fillStyle = 'rgba(198,236,168,0.97)';
			roundRect(ctx, s.x - wpx / 2, y0, wpx, 24, 11);
			ctx.fill();
			ctx.beginPath();
			ctx.moveTo(s.x - 5, bottom);
			ctx.lineTo(s.x + 5, bottom);
			ctx.lineTo(s.x, bottom + 7);
			ctx.closePath();
			ctx.fill();
			ctx.fillStyle = '#2e342b';
			ctx.fillText(label, s.x, y0 + 13);
			bottom = y0 - 3;
		}
		// a pickup: the gift on offer and who it's addressed to, one bubble per
		// parcel (a busy critter can be mailing two)
		for (const [i, job] of list.filter((p) => p.state === 'waiting').entries()) {
			bottom -= drawJobBubble(ctx, job, s.x, bottom, i === 0 && !carried.length) + 3;
		}
	}
}

/**
 * Edge-of-screen arrows pointing at active targets (carried destinations, or
 * the nearest waiting pickup when empty).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawEdgeArrows(ctx, state) {
	const duck = state.duck;
	const W = state.view.w,
		H = state.view.h;
	/** @type {Array<{ x: number, y: number, label: string, col: string }>} */
	const targets = [];
	const carried = state.parcels.filter((p) => p.state === 'carried');
	for (const p of carried) {
		targets.push({
			x: p.to.x,
			y: p.to.y,
			label: `${p.receiver.name} ${p.item} 🪙${parcelValue(p)}`,
			col: '#dbf4c4',
		});
	}
	if (!carried.length) {
		/** @type {Parcel | null} */
		let bp = null;
		let bd = Infinity;
		for (const p of state.parcels) {
			if (p.state !== 'waiting') continue;
			const d = dist2(duck.x, duck.y, p.from.x, p.from.y);
			if (d < bd) {
				bd = d;
				bp = p;
			}
		}
		if (bp) {
			targets.push({
				x: bp.from.x,
				y: bp.from.y,
				label: bp.item + ' 🪙' + parcelValue(bp),
				col: '#fff8e7',
			});
		}
	}
	const m = 26;
	for (const tg of targets) {
		const s = screenOf(state, tg.x, tg.y);
		if (s.x > m && s.x < W - m && s.y > m && s.y < H - m) continue;
		const cx0 = W / 2,
			cy0 = H * 0.55;
		const dx = s.x - cx0,
			dy = s.y - cy0;
		const scale = Math.min(
			Math.abs((dx > 0 ? W - m - cx0 : m - cx0) / (dx || 1e-6)),
			Math.abs((dy > 0 ? H - m - 24 - cy0 : m + 44 - cy0) / (dy || 1e-6)),
		);
		const px = cx0 + dx * scale,
			py = cy0 + dy * scale;
		const ang = Math.atan2(dy, dx);
		ctx.font = '700 12px ui-rounded, system-ui, sans-serif';
		const wpx = ctx.measureText(tg.label).width + 16;
		ctx.fillStyle = tg.col;
		roundRect(ctx, px - wpx / 2, py - 12, wpx, 24, 12);
		ctx.fill();
		ctx.fillStyle = '#2e342b';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(tg.label, px, py + 1);
		ctx.save();
		ctx.translate(px + Math.cos(ang) * (wpx / 2 + 8), py + Math.sin(ang) * 14);
		ctx.rotate(ang);
		ctx.fillStyle = tg.col;
		ctx.beginPath();
		ctx.moveTo(6, 0);
		ctx.lineTo(-4, -5);
		ctx.lineTo(-4, 5);
		ctx.closePath();
		ctx.fill();
		ctx.restore();
	}
}

/**
 * The touch "virtual stick": while paddling, show a ring where the finger
 * first landed and a knob at the (clamped) drag position, so you can see
 * where to drag from without looking at your thumb.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawVirtualStick(ctx, state) {
	const duck = state.duck;
	if (!duck.paddling) return;
	const R = 32;
	const dx = duck.tx - duck.anchorX,
		dy = duck.ty - duck.anchorY;
	const mag = Math.hypot(dx, dy);
	const k = mag > R ? R / mag : 1;
	const kx = duck.anchorX + dx * k,
		ky = duck.anchorY + dy * k;
	ctx.save();
	ctx.globalAlpha = 0.35;
	ctx.fillStyle = '#fff8e7';
	ctx.beginPath();
	ctx.arc(duck.anchorX, duck.anchorY, R, 0, TAU);
	ctx.fill();
	ctx.globalAlpha = 0.55;
	ctx.strokeStyle = '#fff8e7';
	ctx.lineWidth = 2.5;
	ctx.beginPath();
	ctx.arc(duck.anchorX, duck.anchorY, R, 0, TAU);
	ctx.stroke();
	ctx.globalAlpha = 0.9;
	ctx.fillStyle = '#f2b01e';
	ctx.strokeStyle = '#fff8e7';
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.arc(kx, ky, 13, 0, TAU);
	ctx.fill();
	ctx.stroke();
	ctx.restore();
}

/**
 * Draw one full game frame.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} now Milliseconds (RAF timestamp).
 */
export function render(ctx, state, now) {
	const world = state.world;
	if (!world) return;
	const t = now / 1000;
	const W = state.view.w,
		H = state.view.h;
	ctx.setTransform(state.view.dpr, 0, 0, state.view.dpr, 0, 0);

	// meadow
	ctx.fillStyle = '#a3c177';
	ctx.fillRect(0, 0, W, H);
	ctx.fillStyle = 'rgba(255,255,255,0.05)';
	for (let i = 0; i < 5; i++) {
		const gx = ((((i * 733 - state.cam.x * 0.4) % (W + 400)) + W + 400) % (W + 400)) - 200;
		const gy = ((((i * 449 - state.cam.y * 0.4) % (H + 400)) + H + 400) % (H + 400)) - 200;
		ctx.beginPath();
		ctx.ellipse(gx, gy, 180, 90, 0, 0, TAU);
		ctx.fill();
	}

	// canals + water effects
	canalPass(ctx, state, world, t);
	waterBits(ctx, state);

	// depth-sorted entities: trees, dock huts + critters, the duck
	/** @type {Array<{ key: number, kind: 'tree' | 'dock' | 'duck', o?: Tree | Dock }>} */
	const ents = [];
	for (const s of world.scenery) ents.push({ key: s.x + s.y, kind: 'tree', o: s });
	for (const d of world.docks) ents.push({ key: d.hx + d.hy, kind: 'dock', o: d });
	ents.push({ key: state.duck.x + state.duck.y + 40, kind: 'duck' });
	ents.sort((a, b) => a.key - b.key);
	for (const en of ents) {
		if (en.kind === 'tree') drawTree(ctx, state, /** @type {Tree} */ (en.o), t);
		else if (en.kind === 'dock') drawDock(ctx, state, /** @type {Dock} */ (en.o), t);
		else drawDuck(ctx, state, t);
	}

	// markers, floaters, arrows
	drawMarkers(ctx, state, t);
	for (const fl of state.floaters) {
		const s = screenOf(state, fl.x, fl.y);
		ctx.globalAlpha = 1 - fl.t / 1.6;
		ctx.font = '800 17px ui-rounded, system-ui, sans-serif';
		ctx.textAlign = 'center';
		ctx.strokeStyle = 'rgba(255,248,231,0.9)';
		ctx.lineWidth = 4;
		ctx.strokeText(fl.txt, s.x, s.y - 30 - fl.t * 34);
		ctx.fillStyle = fl.col;
		ctx.fillText(fl.txt, s.x, s.y - 30 - fl.t * 34);
		ctx.globalAlpha = 1;
	}
	drawEdgeArrows(ctx, state);
	drawVirtualStick(ctx, state);
}
