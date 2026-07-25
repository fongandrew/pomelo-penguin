/**
 * The expanded planning map (pinch-zoom, pan, tap-to-select a job) and the
 * live corner minimap. Both draw the same world top-down in screen space.
 */

import { drawCritter, drawDuckIcon } from './critters.js';
import { updateMapSub } from './ui.js';
import { clamp, dist2, projX, projY, roundRect, TAU } from './util.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').World} World */
/** @typedef {import('./state.js').Parcel} Parcel */

/**
 * Bubble metrics for a job at scale `s`. Sets `c.font` as a side effect, so
 * the paint pass can measure the same way it draws.
 *
 * @param {CanvasRenderingContext2D} c
 * @param {Parcel} job
 * @param {number} s Scale factor (map zoom).
 */
function planBubbleBox(c, job, s) {
	const iconR = 8 * s;
	const fs = Math.round(13 * s);
	const padX = 5 * s,
		gap = 3 * s;
	c.font = `600 ${fs}px "Noto Color Emoji", ui-rounded, system-ui, sans-serif`;
	const itemW = c.measureText(job.item).width;
	const arrowW = c.measureText('→').width;
	return {
		iconR,
		padX,
		gap,
		itemW,
		arrowW,
		w: padX * 2 + itemW + gap + arrowW + gap + iconR * 2,
		h: Math.max(iconR * 2, fs) + 5 * s,
	};
}

/**
 * A sender's plan bubble: the gift they're mailing, an arrow, then the critter
 * it's addressed to. The item is flavor ("Bear sends honey"); the recipient is
 * the half you actually plan a route around.
 *
 * @param {CanvasRenderingContext2D} c
 * @param {Parcel} job
 * @param {{ x: number, y: number, w: number, h: number }} box Placed rect.
 * @param {{ x: number, y: number }} pin Where the sender sits, for the pointer.
 * @param {number} s Scale factor (map zoom).
 */
function drawPlanBubble(c, job, box, pin, s) {
	const m = planBubbleBox(c, job, s);
	const { x, y, w, h } = box;
	const cx = x + w / 2;
	// a nudged-up bubble grows a leader line back to its critter; one still
	// sitting on the pin just gets the usual speech tail
	if (pin.y - (y + h) > 5 * s) {
		c.strokeStyle = job.color;
		c.lineWidth = Math.max(1, 1.4 * s);
		c.beginPath();
		c.moveTo(cx, y + h);
		c.lineTo(pin.x, pin.y);
		c.stroke();
	}
	c.fillStyle = 'rgba(255,248,231,0.97)';
	c.strokeStyle = job.color;
	c.lineWidth = Math.max(1.2, 1.6 * s);
	roundRect(c, x, y, w, h, h / 2);
	c.fill();
	c.stroke();
	c.beginPath();
	c.moveTo(cx - 3.5 * s, y + h - 1);
	c.lineTo(cx + 3.5 * s, y + h - 1);
	c.lineTo(cx, y + h + 5 * s);
	c.closePath();
	c.fillStyle = 'rgba(255,248,231,0.97)';
	c.fill();
	const my = y + h / 2;
	c.textAlign = 'left';
	c.textBaseline = 'middle';
	c.fillStyle = '#2e342b';
	c.fillText(job.item, x + m.padX, my);
	c.fillStyle = 'rgba(46,52,43,0.5)';
	c.fillText('→', x + m.padX + m.itemW + m.gap, my);
	// recipient: the critter itself, ringed in the pair color
	const icx = x + m.padX + m.itemW + m.gap + m.arrowW + m.gap + m.iconR;
	c.fillStyle = job.color;
	c.beginPath();
	c.arc(icx, my, m.iconR, 0, TAU);
	c.fill();
	c.fillStyle = '#fff';
	c.beginPath();
	c.arc(icx, my, m.iconR - 1.5, 0, TAU);
	c.fill();
	drawCritter(c, job.receiver.id, icx, my + m.iconR * 0.62, m.iconR / 15.5, 1, false);
}

/**
 * Build the world→bigmap projector for the current zoom/pan.
 *
 * @param {State} state
 * @param {World} world
 * @returns {(x: number, y: number) => { x: number, y: number, sc: number }}
 */
function mapProj(state, world) {
	let x0 = 1e9,
		x1 = -1e9,
		y0 = 1e9,
		y1 = -1e9;
	for (const n of world.nodes) {
		const px = projX(n.x, n.y),
			py = projY(n.x, n.y);
		x0 = Math.min(x0, px);
		x1 = Math.max(x1, px);
		y0 = Math.min(y0, py);
		y1 = Math.max(y1, py);
	}
	const bigmap = state.els.bigmap;
	const w = bigmap.width / state.view.dpr,
		h = bigmap.height / state.view.dpr;
	const pad = 40; // room for dock pins + badges near the edges
	const base = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (y1 - y0));
	const sc = base * state.map.zoom;
	// center of the fitted map, then apply pan (in screen px)
	const cx = (x0 + x1) / 2,
		cy = (y0 + y1) / 2;
	const ox = w / 2 - cx * sc + state.map.panX;
	const oy = h / 2 - cy * sc + state.map.panY;
	return (x, y) => ({ x: projX(x, y) * sc + ox, y: projY(x, y) * sc + oy, sc });
}

/**
 * Keep the map from being dragged entirely off-screen.
 *
 * @param {State} state
 */
export function clampMapPan(state) {
	const bigmap = state.els.bigmap;
	const w = bigmap.width / state.view.dpr,
		h = bigmap.height / state.view.dpr;
	const lim = Math.max(w, h) * state.map.zoom * 0.6 + 40;
	state.map.panX = clamp(state.map.panX, -lim, lim);
	state.map.panY = clamp(state.map.panY, -lim, lim);
}

/**
 * Draw the expanded planning map and rebuild its tap targets.
 *
 * @param {CanvasRenderingContext2D} bctx
 * @param {State} state
 * @param {number} now Milliseconds.
 */
export function renderMap(bctx, state, now) {
	const world = state.world;
	if (!world) return;
	const t = now / 1000;
	const dpr = state.view.dpr;
	const bigmap = state.els.bigmap;
	const w = bigmap.width / dpr,
		h = bigmap.height / dpr;
	bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	bctx.clearRect(0, 0, w, h);
	const P = mapProj(state, world);
	const sc = P(0, 0).sc;
	state.map.marks = [];

	// canals
	bctx.lineCap = 'round';
	/**
	 * @param {import('./state.js').Edge} e
	 * @param {string} color
	 * @param {number} width
	 */
	const strokeEdge = (e, color, width) => {
		bctx.strokeStyle = color;
		bctx.lineWidth = width;
		const a = P(e.a.x, e.a.y),
			b = P(e.b.x, e.b.y);
		bctx.beginPath();
		bctx.moveTo(a.x, a.y);
		bctx.lineTo(b.x, b.y);
		bctx.stroke();
	};
	for (const e of world.edges) strokeEdge(e, '#3e9e9b', (e.flowSpeed ? 8 : 5.5) * sc + 2);
	for (const e of world.edges) if (e.flowSpeed) strokeEdge(e, '#26807d', 5.5 * sc + 1);
	// flow chevrons
	bctx.fillStyle = 'rgba(255,255,255,0.85)';
	for (const e of world.edges) {
		if (!e.flowSpeed) continue;
		const a = P(e.a.x, e.a.y),
			b = P(e.b.x, e.b.y);
		const L = Math.hypot(b.x - a.x, b.y - a.y);
		const dx = (b.x - a.x) / L,
			dy = (b.y - a.y) / L;
		const spacing = 26;
		const phase = (((t * 26 * e.flowDir) % spacing) + spacing) % spacing;
		for (let d = phase; d < L; d += spacing) {
			const cx0 = a.x + dx * d,
				cy0 = a.y + dy * d,
				s = e.flowDir;
			bctx.beginPath();
			bctx.moveTo(cx0 + dx * 4.5 * s, cy0 + dy * 4.5 * s);
			bctx.lineTo(cx0 - dx * 2 * s - dy * 3.5, cy0 - dy * 2 * s + dx * 3.5);
			bctx.lineTo(cx0 - dx * 2 * s + dy * 3.5, cy0 - dy * 2 * s - dx * 3.5);
			bctx.closePath();
			bctx.fill();
		}
	}

	const active = state.parcels.filter((p) => p.state !== 'done');

	// dock pins: the resident critter (full-body, drawn), ringed in ITS OWN
	// job's color.
	const sel =
		state.selectedParcel && state.selectedParcel.state !== 'done' ? state.selectedParcel : null;
	const R = 12 * state.map.zoom; // pin radius scales gently with zoom
	/**
	 * @param {import('./state.js').Dock} d
	 * @returns {Parcel[]} What this critter is mailing out (usually one).
	 */
	const outgoing = (d) => active.filter((j) => j.from === d);
	/**
	 * @param {import('./state.js').Dock} d
	 * @returns {boolean} Faded because another job is selected.
	 */
	const dimmed = (d) => !!sel && sel.to !== d && sel.from !== d;
	for (const d of world.docks) {
		const p = P(d.hx, d.hy);
		const myJob = outgoing(d)[0];
		bctx.globalAlpha = dimmed(d) ? 0.35 : 1;
		// colored ring = this critter is sending; grey ring = only receiving
		bctx.fillStyle = '#fff8e7';
		bctx.strokeStyle = myJob ? myJob.color : 'rgba(46,52,43,0.3)';
		bctx.lineWidth = (myJob ? 3 : 1.5) * Math.max(1, state.map.zoom * 0.8);
		bctx.beginPath();
		bctx.arc(p.x, p.y, R, 0, TAU);
		bctx.fill();
		bctx.stroke();
		drawCritter(bctx, d.animal.id, p.x, p.y + R * 0.68, R / 15.5, 1, false);
		bctx.globalAlpha = 1;
		state.map.marks.push({ x: p.x, y: p.y, r: R + 6, dock: d });
	}

	/* ...then the plan bubbles, on top of every pin so none is buried under a
	   neighbouring critter. Placement is a cheap greedy pass over a dozen-odd
	   senders: each bubble wants to sit just above its own pin, and slides up
	   past anything already placed that it would cover. Working bottom-up
	   means the critters nearest the reader keep their natural spot. */
	const zoom = state.map.zoom;
	/** @type {{ job: Parcel, dock: import('./state.js').Dock, pin: { x: number, y: number }, x: number, y: number, w: number, h: number }[]} */
	const bubbles = [];
	const senders = world.docks
		.filter((d) => outgoing(d).length)
		.sort((a, b) => P(b.hx, b.hy).y - P(a.hx, a.hy).y);
	for (const d of senders) {
		const pin = P(d.hx, d.hy);
		let bottom = pin.y - R - 5 * zoom;
		for (const job of outgoing(d)) {
			const { w: bw, h: bh } = planBubbleBox(bctx, job, zoom);
			const x = pin.x - bw / 2;
			let y = bottom - bh;
			for (let guard = 0; guard < bubbles.length + 1; guard++) {
				const hit = bubbles.find(
					(o) => x < o.x + o.w && x + bw > o.x && y < o.y + o.h && y + bh > o.y,
				);
				if (!hit) break;
				y = hit.y - bh - 3;
			}
			y = Math.max(2, y);
			bubbles.push({ job, dock: d, pin, x, y, w: bw, h: bh });
			bottom = y - 3;
		}
	}
	for (const b of bubbles) {
		// per job, not per critter: a two-parcel sender fades the bubble that
		// isn't the selected one
		bctx.globalAlpha = !sel || b.job === sel || sel.to === b.dock ? 1 : 0.35;
		drawPlanBubble(bctx, b.job, b, b.pin, zoom);
		bctx.globalAlpha = 1;
	}

	// only the SELECTED job draws a route line, for precise planning
	if (sel) {
		const a =
			sel.state === 'carried' ? P(state.duck.x, state.duck.y) : P(sel.from.x, sel.from.y);
		const b = P(sel.to.x, sel.to.y);
		const mx = (a.x + b.x) / 2,
			my = (a.y + b.y) / 2;
		const nx = -(b.y - a.y),
			ny = b.x - a.x;
		const nl = Math.hypot(nx, ny) || 1;
		const bow = Math.min(40, Math.hypot(b.x - a.x, b.y - a.y) * 0.18);
		const cx = mx + (nx / nl) * bow,
			cy = my + (ny / nl) * bow;
		bctx.strokeStyle = sel.color;
		bctx.lineWidth = 3.5;
		bctx.setLineDash([7, 5]);
		bctx.lineDashOffset = -t * 16;
		bctx.beginPath();
		bctx.moveTo(a.x, a.y);
		bctx.quadraticCurveTo(cx, cy, b.x, b.y);
		bctx.stroke();
		bctx.setLineDash([]);
		// receiver highlight ring in the pair color
		bctx.strokeStyle = sel.color;
		bctx.lineWidth = 3;
		bctx.beginPath();
		bctx.arc(b.x, b.y, R + 4, 0, TAU);
		bctx.stroke();
	}

	// duck
	const dp = P(state.duck.x, state.duck.y);
	const dr = 5 * Math.max(1, state.map.zoom * 0.9);
	bctx.fillStyle = '#fff';
	bctx.strokeStyle = '#2e342b';
	bctx.lineWidth = 1.5;
	bctx.beginPath();
	bctx.arc(dp.x, dp.y, dr, 0, TAU);
	bctx.fill();
	bctx.stroke();
	drawDuckIcon(bctx, dp.x, dp.y - dr - 6, 0.45 * Math.max(1, state.map.zoom * 0.9));
}

/**
 * Build the world→minimap projector (fit-to-canvas, no zoom).
 *
 * @param {State} state
 * @param {World} world
 * @returns {(x: number, y: number) => { x: number, y: number, sc: number }}
 */
function miniProj(state, world) {
	let x0 = 1e9,
		x1 = -1e9,
		y0 = 1e9,
		y1 = -1e9;
	for (const n of world.nodes) {
		const px = projX(n.x, n.y),
			py = projY(n.x, n.y);
		x0 = Math.min(x0, px);
		x1 = Math.max(x1, px);
		y0 = Math.min(y0, py);
		y1 = Math.max(y1, py);
	}
	const minicv = state.els.minicanvas;
	const w = minicv.width / state.view.dpr,
		h = minicv.height / state.view.dpr;
	const pad = 12;
	const sc = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (y1 - y0));
	const ox = (w - (x1 - x0) * sc) / 2 - x0 * sc;
	const oy = (h - (y1 - y0) * sc) / 2 - y0 * sc;
	return (x, y) => ({ x: projX(x, y) * sc + ox, y: projY(x, y) * sc + oy, sc });
}

/**
 * Draw the live corner minimap. Current highways are indicated by their
 * darker water color only — no animated chevrons or direction arrows, which
 * made the tiny map unreadable; the expanded planner keeps the detail.
 *
 * @param {CanvasRenderingContext2D} mctx
 * @param {State} state
 */
export function renderMini(mctx, state) {
	const world = state.world;
	if (!world) return;
	const dpr = state.view.dpr;
	const minicv = state.els.minicanvas;
	const w = minicv.width / dpr,
		h = minicv.height / dpr;
	mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	mctx.clearRect(0, 0, w, h);
	const P = miniProj(state, world);
	mctx.lineCap = 'round';
	// canals: currents draw darker + thicker, with a faint static center line
	for (const e of world.edges) {
		const a = P(e.a.x, e.a.y),
			b = P(e.b.x, e.b.y);
		mctx.strokeStyle = e.flowSpeed ? '#26807d' : '#3e9e9b';
		mctx.lineWidth = (e.flowSpeed ? 4.5 : 3.2) * a.sc + 1.4;
		mctx.beginPath();
		mctx.moveTo(a.x, a.y);
		mctx.lineTo(b.x, b.y);
		mctx.stroke();
	}
	mctx.strokeStyle = 'rgba(255,255,255,0.4)';
	for (const e of world.edges) {
		if (!e.flowSpeed) continue;
		const a = P(e.a.x, e.a.y),
			b = P(e.b.x, e.b.y);
		mctx.lineWidth = 1.2;
		mctx.beginPath();
		mctx.moveTo(a.x, a.y);
		mctx.lineTo(b.x, b.y);
		mctx.stroke();
	}
	// dock dots: sender jobs colored, pure-receiver docks pale
	const active = state.parcels.filter((p) => p.state !== 'done');
	for (const d of world.docks) {
		const p = P(d.hx, d.hy);
		const myJob = active.find((j) => j.from === d && j.state !== 'done');
		mctx.fillStyle = myJob ? myJob.color : 'rgba(255,248,231,0.85)';
		mctx.strokeStyle = 'rgba(46,52,43,0.35)';
		mctx.lineWidth = 1;
		mctx.beginPath();
		mctx.arc(p.x, p.y, myJob ? 3.4 : 2.4, 0, TAU);
		mctx.fill();
		mctx.stroke();
	}
	// the duck itself: a tiny drawn duck on a soft halo (reads better than a
	// dot among the colored dock dots)
	const dp = P(state.duck.x, state.duck.y);
	mctx.fillStyle = 'rgba(255,255,255,0.85)';
	mctx.beginPath();
	mctx.ellipse(dp.x, dp.y - 2, 8.5, 6.5, 0, 0, TAU);
	mctx.fill();
	drawDuckIcon(mctx, dp.x, dp.y, 0.32);
}

/**
 * Handle a tap on the expanded map: select/deselect the job at that pin.
 *
 * @param {State} state
 * @param {number} x Bigmap-local CSS px.
 * @param {number} y
 */
export function mapTap(state, x, y) {
	/** @type {import('./state.js').MapMark | null} */
	let best = null;
	let bd = Infinity;
	for (const m of state.map.marks) {
		const rr = m.r || 22;
		const d = dist2(x, y, m.x, m.y);
		if (d < rr * rr && d < bd) {
			bd = d;
			best = m;
		}
	}
	if (!best) {
		state.selectedParcel = null;
		updateMapSub(state);
		return;
	}
	const dock = best.dock;
	// jobs this dock is sending first, then ones it's receiving; tapping again
	// steps through them (a busy critter can be mailing two parcels) and off
	// the end clears the selection
	const jobs = [
		...state.parcels.filter((p) => p.from === dock && p.state === 'waiting'),
		...state.parcels.filter((p) => p.to === dock && p.state !== 'done'),
	];
	const at = state.selectedParcel ? jobs.indexOf(state.selectedParcel) : -1;
	state.selectedParcel = at < 0 ? (jobs[0] ?? null) : (jobs[at + 1] ?? null);
	updateMapSub(state);
}
