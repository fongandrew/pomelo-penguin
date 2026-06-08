/**
 * All canvas drawing. Pure output: reads `state` (+ its `layout`/`clock`) and
 * paints; it never mutates game state beyond Bronty's eased display fields
 * (`x`/`y`/`mouth`/`tuck`, which are presentation-only). Game-time animations key
 * off `state.clock` (seconds) so they stay in sync with the simulation and pause
 * with it. The staff, the leaves, and Bronty's neck all derive their height from
 * the same `yForDia`, so a note's pixel position always equals its pitch.
 */

import { BRONTY, BRONTY_RISE_DELAY, CHOMP_DURATION, MODE, PHASE } from './constants.js';
import { diatonic } from './pitch.js';
import { leafX } from './scoring.js';
import { scrollSpeed, yForDia } from './view.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Leaf} Leaf */
/** @typedef {import('./view.js').Layout} Layout */

/** Landmark diatonic positions per clef (distinct leaf color — spec §6/§11). */
const LANDMARK_DIA = {
	treble: new Set([diatonic('C', 4), diatonic('G', 4)]),
	bass: new Set([diatonic('C', 4), diatonic('F', 3)]),
};

/** Accidental code → its Noto Music glyph (sharp, flat, natural). @type {Record<string, string>} */
const ACC_GLYPH = { '#': '♯', b: '♭', n: '♮' };

/**
 * Where the symbol's pitch-reference point sits, as a fraction of its ink height
 * measured DOWN from the ink top (0 = top of ink, 1 = bottom). A ♯/♮ references
 * its center (0.5); a ♭ references its bowl, which sits low because the stem rises
 * above it. @type {Record<string, number>}
 */
const ACC_REF = { '♯': 0.5, '♮': 0.5, '♭': 0.72 };

/**
 * Cached ink ratios (extent above/below the alphabetic baseline ÷ font size) per
 * accidental glyph, measured once from the loaded webfont. Like the clef's baked
 * ratios, but measured live so each engine centers on its OWN rendering — there's
 * no cross-engine constant to disagree on. @type {Record<string, { asc: number, desc: number }> | null}
 */
let accInk = null;

/**
 * Draw an accidental glyph so its pitch-reference point lands exactly on `(x, y)`.
 * Uses the Noto Music webfont (so it matches the clef's quality); placement comes
 * from the glyph's measured ink box, not a guessed baseline offset. Drawn only
 * once the font is ready (same as the clef) so the measurement is real.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {'#' | 'b' | 'n'} acc
 * @param {number} x Horizontal center.
 * @param {number} y Target staff Y for the reference point.
 * @param {number} size Font size in px.
 * @param {number} [alpha]
 */
function drawAccidental(ctx, acc, x, y, size, alpha = 1) {
	if (!clefFontReady) return;
	const glyph = ACC_GLYPH[acc];
	if (!glyph) return;
	ctx.save();
	ctx.fillStyle = '#3f2a12';
	ctx.textAlign = 'center';
	ctx.textBaseline = 'alphabetic';
	ctx.font = `${size}px "Noto Music", serif`;
	if (!accInk) {
		accInk = {};
		for (const g of Object.values(ACC_GLYPH)) {
			const m = ctx.measureText(g);
			accInk[g] = {
				asc: (m.actualBoundingBoxAscent || 0) / size,
				desc: (m.actualBoundingBoxDescent || 0) / size,
			};
		}
	}
	const ink = accInk[glyph] ?? { asc: 0.5, desc: 0.5 };
	const asc = ink.asc * size;
	const desc = ink.desc * size;
	// Reference point's distance below the baseline = (top of ink) + ref·height.
	const refBelowBaseline = -asc + (ACC_REF[glyph] ?? 0.5) * (asc + desc);
	ctx.globalAlpha = alpha;
	ctx.fillText(glyph, x, y - refBelowBaseline);
	ctx.restore();
}

// The clef glyph comes from the Noto Music webfont. Drawn only once the font has
// loaded; until then the staff renders without it (no layout shift, no error).
let clefFontReady = false;
if (typeof document !== 'undefined' && document.fonts?.load) {
	document.fonts
		.load('48px "Noto Music"')
		.then(() => {
			clefFontReady = true;
		})
		.catch(() => {});
}

/**
 * Paint a full frame.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
export function draw(ctx, state) {
	const { view, layout } = state;
	ctx.clearRect(0, 0, view.w, view.h);
	drawStaff(ctx, state);
	drawHitLine(ctx, layout);
	drawLeaves(ctx, state);
	drawMarks(ctx, state);
	drawBronty(ctx, state);
	drawPopups(ctx, state);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawStaff(ctx, state) {
	const { view, layout } = state;
	const top = yForDia(layout, layout.topLineDia);
	const bot = yForDia(layout, layout.bottomLineDia);
	const pad = layout.lineGap * 1.6;

	ctx.fillStyle = 'rgba(255,246,227,0.93)';
	ctx.fillRect(0, top - pad, view.w, bot - top + pad * 2);

	ctx.strokeStyle = '#caa56f';
	ctx.lineWidth = 2;
	for (let d = layout.bottomLineDia; d <= layout.topLineDia; d += 2) {
		const y = yForDia(layout, d);
		ctx.beginPath();
		ctx.moveTo(0, y);
		ctx.lineTo(view.w, y);
		ctx.stroke();
	}

	if (clefFontReady) drawClef(ctx, layout);
	if (state.phase === PHASE.PLAY) drawKeySig(ctx, state);
}

/**
 * Draw the key signature: each accidental once, just right of the clef, at its
 * canonical staff position. Drawn during play only (the picker/practice staff has
 * no song, so no key).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawKeySig(ctx, state) {
	const { layout, keyMarks } = state;
	const step = layout.lineGap * 1.05;
	keyMarks.forEach((mark, i) => {
		const x = layout.keySigX + i * step;
		const y = yForDia(layout, mark.dia);
		drawAccidental(ctx, mark.acc, x, y, layout.lineGap * 2.7);
	});
}

/**
 * Draw the active clef glyph, sized to the staff and centered on its anchor line.
 * Sizing/placement come from the glyph's baked ink ratios (see CLEF_GEOM), not a
 * runtime `measureText` or pixel scan — both proved unreliable (engine-divergent
 * metrics; a webfont-load race that cached fallback ratios). The rendered outline
 * is font-determined and identical across engines, so constants keep the clef
 * pixel-aligned on Chrome and iPad Safari alike.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Layout} layout
 */
function drawClef(ctx, layout) {
	const targetH = layout.clefHSpaces * layout.lineGap;
	const inkRatio = layout.clefAscRatio + layout.clefDescRatio;
	const size = inkRatio > 0 ? targetH / inkRatio : targetH;
	// Ink center sits (asc - desc)/2 ABOVE the baseline; offset the baseline so the
	// ink box centers on the clef's anchor line.
	const baselineY =
		yForDia(layout, layout.clefCenter) +
		((layout.clefAscRatio - layout.clefDescRatio) / 2) * size +
		layout.clefDy * layout.lineGap;
	ctx.save();
	ctx.fillStyle = '#3f2a12';
	ctx.textAlign = 'left';
	ctx.textBaseline = 'alphabetic';
	ctx.font = `${size}px "Noto Music"`;
	ctx.fillText(layout.glyph, layout.clefX, baselineY);
	ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Layout} layout
 */
function drawHitLine(ctx, layout) {
	const top = yForDia(layout, layout.topLineDia) - layout.lineGap * 1.6;
	const bot = yForDia(layout, layout.bottomLineDia) + layout.lineGap * 1.6;
	const g = ctx.createLinearGradient(layout.hitX - 8, 0, layout.hitX + 8, 0);
	g.addColorStop(0, 'rgba(255,126,196,0)');
	g.addColorStop(0.5, 'rgba(255,126,196,.85)');
	g.addColorStop(1, 'rgba(255,126,196,0)');
	ctx.fillStyle = g;
	ctx.fillRect(layout.hitX - 9, top, 18, bot - top);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawLeaves(ctx, state) {
	const { view, layout, clock, bronty, keyLetters } = state;
	const turn = state.mode === MODE.TURN;
	const speed = scrollSpeed(view, layout, state.travelSec);
	// Turn mode places notes by their queue index relative to the eased cursor.
	const spacing = Math.max(140, (view.w - layout.hitX) / 4.5);
	const landmark = LANDMARK_DIA[state.clef];
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';

	for (const leaf of state.leaves) {
		// In turn mode an eaten leaf stays pinned at the line (where it was
		// chomped) rather than riding the queue left, so it disappears into
		// Bronty's mouth instead of sailing past it.
		let x = turn
			? leaf.state === 'hit'
				? layout.hitX
				: layout.hitX + (leaf.index - state.turnScroll) * spacing
			: leafX(leaf, layout, speed, clock);
		let y = yForDia(layout, leaf.dia);
		let scale = 1;
		let alpha = 1;

		if (leaf.state === 'hit') {
			// Fly into Bronty's mouth and shrink.
			const k = Math.min((clock - leaf.eatT) / 0.3, 1);
			x += (bronty.x - x) * k;
			y += (bronty.y - y) * k;
			scale = 1 - 0.85 * k;
			alpha = 1 - k;
			if (k >= 1) continue;
		} else if (leaf.state === 'missed') {
			// Drop away quickly once past the line so kids stop hunting a dead note.
			const k = Math.min((clock - leaf.missT) / 0.22, 1);
			alpha = 1 - k;
			y += k * 46;
			scale = 1 - 0.4 * k;
			if (k >= 1) continue;
		}
		if (x < -60 || x > view.w + 60) continue;

		// Every leaf is the same size — the game is about pressing on the beat, not
		// holding, so note duration isn't shown.
		const rx = layout.leafRx;
		const ry = layout.lineGap * 0.4;

		// Ledger lines for notes sitting off the 5-line staff.
		const halfW = rx + 11;
		ctx.strokeStyle = '#8a571c';
		ctx.lineWidth = 4.5;
		ctx.lineCap = 'round';
		for (let d = layout.bottomLineDia - 2; d >= leaf.dia; d -= 2) {
			const yy = yForDia(layout, d);
			ctx.beginPath();
			ctx.moveTo(x - halfW, yy);
			ctx.lineTo(x + halfW, yy);
			ctx.stroke();
		}
		for (let d = layout.topLineDia + 2; d <= leaf.dia; d += 2) {
			const yy = yForDia(layout, d);
			ctx.beginPath();
			ctx.moveTo(x - halfW, yy);
			ctx.lineTo(x + halfW, yy);
			ctx.stroke();
		}
		ctx.lineCap = 'butt';

		ctx.save();
		ctx.globalAlpha = alpha;
		ctx.translate(x, y);
		ctx.scale(scale, scale);
		// Landmark notes get a distinct anchor color (spec §6/§11).
		ctx.fillStyle = landmark.has(leaf.dia) ? '#ffd34e' : '#74c947';
		ctx.beginPath();
		ctx.ellipse(0, 0, rx, ry, Math.PI * 0.12, 0, 7);
		ctx.fill();
		ctx.strokeStyle = '#4f9e2c';
		ctx.lineWidth = 2;
		ctx.stroke();
		ctx.strokeStyle = 'rgba(60,125,34,.55)';
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.moveTo(-rx * 0.7, ry * 0.25);
		ctx.lineTo(rx * 0.7, -ry * 0.25);
		ctx.stroke();
		ctx.restore();

		// Accidental on the note: show its ♯/♭ unless the key signature already
		// implies it, and a ♮ when the note cancels the key. (Per-note relative to
		// the key, not tracked across a measure — clearer for a new reader.)
		const keyAcc = keyLetters[leaf.letter];
		/** @type {'' | '#' | 'b' | 'n'} */
		let accCode = '';
		if (leaf.acc) {
			if (leaf.acc !== keyAcc) accCode = leaf.acc;
		} else if (keyAcc) {
			accCode = 'n';
		}
		if (accCode) {
			const ax = x - (rx + layout.lineGap * 0.62) * scale;
			drawAccidental(ctx, accCode, ax, y, layout.lineGap * 2.4 * scale, alpha);
		}
	}
}

/**
 * Draw the practice-mode staff markers: a notehead at the hit line at each
 * recently-pressed note's height, with ledger lines, fading out (spec §8).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawMarks(ctx, state) {
	const { layout, clock } = state;
	state.marks = state.marks.filter((mk) => clock - mk.born < 1.4);
	if (state.marks.length === 0) return;
	const rx = layout.leafRx;
	const ry = layout.lineGap * 0.4;
	const halfW = rx + 11;
	for (const mk of state.marks) {
		const alpha = 1 - (clock - mk.born) / 1.4;
		const y = yForDia(layout, mk.dia);
		ctx.save();
		ctx.globalAlpha = Math.max(0, alpha);
		ctx.strokeStyle = '#8a571c';
		ctx.lineWidth = 4.5;
		ctx.lineCap = 'round';
		for (let d = layout.bottomLineDia - 2; d >= mk.dia; d -= 2) {
			const yy = yForDia(layout, d);
			ctx.beginPath();
			ctx.moveTo(layout.hitX - halfW, yy);
			ctx.lineTo(layout.hitX + halfW, yy);
			ctx.stroke();
		}
		for (let d = layout.topLineDia + 2; d <= mk.dia; d += 2) {
			const yy = yForDia(layout, d);
			ctx.beginPath();
			ctx.moveTo(layout.hitX - halfW, yy);
			ctx.lineTo(layout.hitX + halfW, yy);
			ctx.stroke();
		}
		ctx.lineCap = 'butt';
		ctx.fillStyle = '#37b08a';
		ctx.strokeStyle = '#1f6b53';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.ellipse(layout.hitX, y, rx, ry, Math.PI * 0.12, 0, 7);
		ctx.fill();
		ctx.stroke();
		ctx.restore();
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawBronty(ctx, state) {
	const { layout, clock, bronty, streak } = state;
	const playing = state.phase === PHASE.PLAY;
	const gap = layout.lineGap;
	const restNoteY = yForDia(layout, layout.landmarkDia);

	// `bronty.x/y` is the MOUTH (bite) point — the thing that eats. Its target is
	// the note at the hit line during a chomp, or a resting spot by the clef.
	if (bronty.mode === 'chomp' && clock > bronty.chompUntil) bronty.mode = 'rest';
	if (bronty.mode === 'rest') {
		bronty.tx = layout.restHeadX + BRONTY.mouthDx;
		bronty.ty = restNoteY + BRONTY.mouthDy;
	}
	const k = bronty.mode === 'chomp' ? 0.35 : 0.12;
	bronty.x += (bronty.tx - bronty.x) * k;
	bronty.y += (bronty.ty - bronty.y) * k;

	let openTarget = 0;
	if (bronty.mode === 'chomp') {
		openTarget = bronty.chompUntil - clock > CHOMP_DURATION * 0.4 ? 1 : 0.1;
	}
	bronty.mouth += (openTarget - bronty.mouth) * 0.4;

	const sad = clock < bronty.sadUntil;
	let mood = Math.min(streak / 5, 1);
	if (sad) mood = -1;

	// Tilt the head to face the note (snout down for low notes, up for high) so the
	// leaf goes into the mouth. Then place the head CENTER back-left of the mouth
	// point, accounting for the tilt — the mouth, not the head center, is on the note.
	const maxTilt = 0.42;
	const tilt =
		Math.max(-1, Math.min(1, (bronty.y - (restNoteY + BRONTY.mouthDy)) / (gap * 5))) * maxTilt;
	const cos = Math.cos(tilt);
	const sin = Math.sin(tilt);
	const hx = bronty.x - (BRONTY.mouthDx * cos - BRONTY.mouthDy * sin);
	const hy = bronty.y - (BRONTY.mouthDx * sin + BRONTY.mouthDy * cos);

	// Tuck the whole body straight down out of the way until play begins — and
	// hold the tuck for the first second so his head doesn't cover the clef
	// before the player has seen it.
	const raised = playing && clock > BRONTY_RISE_DELAY;
	bronty.tuck += ((raised ? 0 : 1) - bronty.tuck) * 0.09;
	ctx.save();
	ctx.translate(0, gap * 3.4 * bronty.tuck);

	// Neck: a tapering stack of circles attaching to the BACK of the head (rotated
	// with the tilt), shaped as an S (cubic bezier) like a brontosaurus — the base
	// slips off the LEFT edge, rises in a near-vertical column just inside the
	// edge, then sweeps forward (horizontally) into the head. Both ends have
	// horizontal tangents (controls level with their endpoints) and the two
	// controls share the column's x, so the middle is vertical. Anchored to the
	// head, so it's the same size on any screen and clear of the keyboard.
	const backX = hx + (BRONTY.backDx * cos - BRONTY.backDy * sin);
	const backY = hy + (BRONTY.backDx * sin + BRONTY.backDy * cos);
	const colX = gap * 0.9 + layout.contentLeft * 0.25; // vertical column, near the left edge
	const drop = gap * 5; // how far the column descends below the head
	const c1x = colX;
	const c1y = backY + drop; // bottom of the column (horizontal tangent at the base)
	const c2x = colX;
	const c2y = backY; // top of the column (horizontal tangent at the head)
	const ax = colX - gap * 2.4; // base, off the left edge
	const ay = backY + drop;
	const segs = 20;
	for (let i = 0; i <= segs; i++) {
		const t = i / segs;
		const u = 1 - t;
		const px = u * u * u * ax + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * backX;
		const py = u * u * u * ay + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * backY;
		const r = 26 - 12 * t;
		ctx.fillStyle = i % 2 ? '#268367' : '#2f9777';
		ctx.beginPath();
		ctx.arc(px, py, r, 0, 7);
		ctx.fill();
	}

	// Head.
	ctx.save();
	ctx.translate(hx, hy);
	ctx.rotate(tilt);
	ctx.fillStyle = '#37b08a';
	ctx.beginPath();
	ctx.ellipse(0, 0, 30, 24, 0, 0, 7);
	ctx.fill();
	ctx.beginPath();
	ctx.ellipse(20, 4, 16, 13, 0, 0, 7);
	ctx.fill();
	ctx.fillStyle = 'rgba(189,238,222,.6)';
	ctx.beginPath();
	ctx.ellipse(-4, 8, 16, 9, 0, 0, 7);
	ctx.fill();

	const eyeY = -8;
	ctx.fillStyle = '#fff';
	ctx.beginPath();
	ctx.arc(2, eyeY, 8, 0, 7);
	ctx.fill();
	ctx.fillStyle = '#22303a';
	const look = sad ? 2 : -1;
	ctx.beginPath();
	ctx.arc(2 + look, eyeY + (sad ? 2 : 0), 4, 0, 7);
	ctx.fill();

	ctx.strokeStyle = '#1f6b53';
	ctx.lineWidth = 3;
	ctx.lineCap = 'round';
	ctx.beginPath();
	if (sad) {
		ctx.moveTo(-4, eyeY - 9);
		ctx.lineTo(8, eyeY - 12);
	} else {
		ctx.moveTo(-4, eyeY - 12);
		ctx.lineTo(8, eyeY - 11);
	}
	ctx.stroke();

	ctx.fillStyle = '#7a2233';
	ctx.strokeStyle = '#1f6b53';
	ctx.lineWidth = 3;
	if (bronty.mouth > 0.15) {
		ctx.beginPath();
		ctx.moveTo(10, 6);
		ctx.lineTo(34, 6 - 8 * bronty.mouth);
		ctx.lineTo(34, 10 + 10 * bronty.mouth);
		ctx.closePath();
		ctx.fill();
	} else {
		ctx.beginPath();
		ctx.moveTo(12, 10);
		ctx.quadraticCurveTo(22, 10 + mood * 9, 32, 10);
		ctx.stroke();
	}
	ctx.restore();
	ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawPopups(ctx, state) {
	const { layout, clock } = state;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	state.popups = state.popups.filter((p) => clock - p.born < 0.7);
	for (const p of state.popups) {
		const k = (clock - p.born) / 0.7;
		const a = 1 - k;
		const s = 1 + k * 0.8;
		ctx.save();
		ctx.globalAlpha = a;
		ctx.fillStyle = '#fff';
		ctx.font = `${layout.lineGap * 1.9 * s}px 'Lilita One', cursive`;
		ctx.shadowColor = 'rgba(255,126,196,.9)';
		ctx.shadowBlur = 18;
		ctx.fillText(p.letter, layout.hitX, yForDia(layout, p.dia) - k * 22);
		ctx.restore();
	}
}
