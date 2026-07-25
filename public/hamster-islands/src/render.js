/**
 * All canvas drawing. Pure read of the state — no mutation besides the ctx.
 * The camera transform maps world → canvas; everything is drawn in world
 * coordinates. The water surface is sampled through waterYAt so wave crests
 * lift the sea, the rafts, and the shimmer line consistently.
 */

import { H, WATER_Y } from './constants.js';
import { matter } from './matter.js';
import { waterYAt } from './physics.js';
import { predict } from './predict.js';
import { ROCK_BASE_Y } from './world.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./matter.js').GameBody} GameBody */
/** @typedef {import('./levels.js').IslandSpec} IslandSpec */

const TAU = Math.PI * 2;

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
export function draw(ctx, state) {
	const cam = state.cam;
	const level = state.level;
	const t = state.timeMs;
	const view = state.view;
	const sx = (ctx.canvas.width / view.w) * cam.z;
	const sy = (ctx.canvas.height / view.h) * cam.z;
	ctx.setTransform(sx, 0, 0, sy, -cam.x * sx, -cam.y * sy);
	const vw = view.w / cam.z;
	const vh = view.h / cam.z;
	// Sea/underwater fills must reach the bottom of whatever the view exposes.
	const seaBottom = Math.max(H, cam.y + vh) + 10;
	ctx.clearRect(cam.x - 2, cam.y - 2, vw + 4, vh + 4);

	// Sky + sun.
	const g = ctx.createLinearGradient(0, 0, 0, WATER_Y);
	g.addColorStop(0, level.theme.skyTop);
	g.addColorStop(1, level.theme.skyBot);
	ctx.fillStyle = g;
	ctx.fillRect(cam.x, cam.y - 4, vw, WATER_Y - cam.y + 4);
	ctx.fillStyle = level.theme.sun;
	ctx.beginPath();
	ctx.arc(cam.x + vw * 0.84, cam.y + vh * 0.14, 42 / cam.z, 0, TAU);
	ctx.fill();

	drawSea(ctx, state, cam.x - 10, cam.x + vw + 10, seaBottom);

	// Ambient: fish silhouettes under water / snow above it.
	if (level.theme.ambient === 'snow') {
		ctx.fillStyle = 'rgba(255,255,255,.85)';
		for (const f of state.ambient) {
			if (f.x < cam.x - 20 || f.x > cam.x + vw + 20) continue;
			ctx.beginPath();
			ctx.arc(f.x, f.y, 2.2 * f.s, 0, TAU);
			ctx.fill();
		}
	} else {
		for (const f of state.ambient) {
			if (f.x < cam.x - 30 || f.x > cam.x + vw + 30) continue;
			ctx.save();
			ctx.translate(f.x, f.y);
			ctx.scale(f.dir * f.s, f.s);
			ctx.globalAlpha = 0.4;
			ctx.fillStyle = '#0e5a78';
			ctx.beginPath();
			ctx.ellipse(0, 0, 12, 7, 0, 0, TAU);
			ctx.fill();
			ctx.beginPath();
			ctx.moveTo(-12, 0);
			ctx.lineTo(-20, -6);
			ctx.lineTo(-20, 6);
			ctx.fill();
			ctx.restore();
			ctx.globalAlpha = 1;
		}
	}

	drawIslands(ctx, state);
	for (const rock of level.rocks) drawRock(ctx, rock, level.ice);
	for (const u of level.urchins) drawUrchin(ctx, u.x, t);
	for (const s of state.sharks) drawShark(ctx, s);

	// Placed items.
	if (state.engine) {
		const { Composite } = matter();
		for (const body of Composite.allBodies(state.engine.world)) {
			const b = /** @type {GameBody} */ (body);
			if (b.gItem) drawItem(ctx, b);
		}
	}

	drawCrabs(ctx, state);

	// Submersion tint + surface shimmer, both following the wave surface.
	drawWaterOverlay(ctx, state, cam.x - 10, cam.x + vw + 10, seaBottom);

	drawFish(ctx, state);
	drawPreview(ctx, state);
	drawHamster(ctx, state);
	drawWind(ctx, state, cam.x, cam.y, vw, vh);

	for (const p of state.particles) {
		ctx.globalAlpha = Math.max(0, p.life);
		ctx.fillStyle = p.c;
		ctx.beginPath();
		ctx.arc(p.x, p.y, 3, 0, TAU);
		ctx.fill();
	}
	for (const s of state.sparkles) {
		ctx.globalAlpha = Math.max(0, s.life);
		ctx.fillStyle = s.c;
		ctx.fillRect(s.x, s.y, 5, 5);
	}
	ctx.globalAlpha = 1;
}

/**
 * Sea body: top edge sampled along the (possibly wavy) surface.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} x0
 * @param {number} x1
 * @param {number} yb Bottom of the fill — the deepest point the view can show.
 */
function drawSea(ctx, state, x0, x1, yb) {
	const { level, timeMs } = state;
	const sg = ctx.createLinearGradient(0, WATER_Y - (level.waves?.height ?? 0), 0, H);
	sg.addColorStop(0, level.theme.seaTop);
	sg.addColorStop(1, level.theme.seaBot);
	ctx.fillStyle = sg;
	ctx.beginPath();
	ctx.moveTo(x0, waterYAt(level, timeMs, x0));
	for (let x = x0; x <= x1; x += 20) ctx.lineTo(x, waterYAt(level, timeMs, x));
	ctx.lineTo(x1, yb);
	ctx.lineTo(x0, yb);
	ctx.closePath();
	ctx.fill();
}

/**
 * Translucent tint over everything below the surface + the shimmer line.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} x0
 * @param {number} x1
 * @param {number} yb Bottom of the fill — the deepest point the view can show.
 */
function drawWaterOverlay(ctx, state, x0, x1, yb) {
	const { level, timeMs } = state;
	ctx.fillStyle = 'rgba(70,170,205,.34)';
	ctx.beginPath();
	ctx.moveTo(x0, waterYAt(level, timeMs, x0));
	for (let x = x0; x <= x1; x += 20) ctx.lineTo(x, waterYAt(level, timeMs, x));
	ctx.lineTo(x1, yb);
	ctx.lineTo(x0, yb);
	ctx.closePath();
	ctx.fill();

	ctx.strokeStyle = 'rgba(255,255,255,.5)';
	ctx.lineWidth = 2;
	ctx.beginPath();
	let first = true;
	for (let x = x0; x <= x1; x += 20) {
		const y = waterYAt(level, timeMs, x) + Math.sin(x / 40 + timeMs / 600) * 3;
		if (first) {
			ctx.moveTo(x, y);
			first = false;
		} else ctx.lineTo(x, y);
	}
	ctx.stroke();

	// Current streaks: little drifting dashes that show which way the water pulls.
	const cur = level.current;
	if (cur) {
		const target = Math.sin((timeMs / cur.period) * TAU) * cur.strength;
		if (Math.abs(target) > 0.25) {
			ctx.strokeStyle = 'rgba(255,255,255,.28)';
			ctx.lineWidth = 2.5;
			for (let i = 0; i < 14; i++) {
				const px = x0 + ((i * 173 + timeMs * 0.12 * Math.sign(target)) % (x1 - x0));
				const wx = px < x0 ? px + (x1 - x0) : px;
				const wy = WATER_Y + 26 + ((i * 61) % 90);
				ctx.beginPath();
				ctx.moveTo(wx, wy);
				ctx.lineTo(wx + 14 * Math.sign(target), wy);
				ctx.stroke();
			}
		}
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawIslands(ctx, state) {
	const { level } = state;
	level.islands.forEach((isle, i) => {
		const finish = i === level.islands.length - 1;
		if (isle.volcano) drawVolcanoIsland(ctx, state, isle, i);
		else drawIsland(ctx, state, isle, finish, i);
	});
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {IslandSpec} isle
 * @param {boolean} finish
 * @param {number} index
 */
function drawIsland(ctx, state, isle, finish, index) {
	const { theme } = state.level;
	const topY = WATER_Y - 30;
	const hw = isle.hw;
	ctx.save();
	ctx.translate(isle.x, topY);
	// Submerged base: a tapering column visible through the water tint, so
	// the island reads as a sea mount rather than a floating pancake.
	ctx.fillStyle = theme.sand1;
	ctx.beginPath();
	ctx.moveTo(-hw - 2, 14);
	ctx.lineTo(-hw + 14, 130);
	ctx.lineTo(hw - 14, 130);
	ctx.lineTo(hw + 2, 14);
	ctx.closePath();
	ctx.fill();
	ctx.beginPath();
	ctx.ellipse(0, 22, hw + 8, 26, 0, 0, TAU);
	ctx.fill();
	ctx.fillStyle = theme.sand2;
	ctx.beginPath();
	ctx.ellipse(0, 2, hw, 16, 0, 0, TAU);
	ctx.fill();
	ctx.fillStyle = theme.grass;
	ctx.beginPath();
	ctx.ellipse(0, -4, hw - 6, 11, 0, 0, TAU);
	ctx.fill();
	if (finish) {
		// Checkered finish flag.
		ctx.fillStyle = '#7a5a3a';
		ctx.fillRect(hw - 34, -80, 7, 74);
		ctx.fillStyle = '#fff';
		ctx.fillRect(hw - 27, -80, 34, 24);
		ctx.fillStyle = '#333';
		for (let i = 0; i < 4; i++) {
			for (let j = 0; j < 3; j++) {
				if ((i + j) % 2 === 0) ctx.fillRect(hw - 27 + i * 8.5, -80 + j * 8, 8.5, 8);
			}
		}
	} else if (index > 0 && index <= state.checkpoint) {
		// Little pennant on every island already reached.
		ctx.fillStyle = '#8a6638';
		ctx.fillRect(-hw + 14, -46, 4, 40);
		ctx.fillStyle = '#ff5a5a';
		ctx.beginPath();
		ctx.moveTo(-hw + 18, -46);
		ctx.lineTo(-hw + 44, -38);
		ctx.lineTo(-hw + 18, -30);
		ctx.closePath();
		ctx.fill();
	}
	ctx.restore();
}

/**
 * A rocky cone with a crater; glows when about to blow.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {IslandSpec} isle
 * @param {number} index
 */
function drawVolcanoIsland(ctx, state, isle, index) {
	const v = state.volcanoes.find((x) => x.island === index);
	const topY = WATER_Y - 30;
	const hw = isle.hw;
	const peak = -66;
	ctx.save();
	ctx.translate(isle.x, topY);
	ctx.fillStyle = '#6f625a';
	ctx.beginPath();
	ctx.moveTo(-hw - 2, 14);
	ctx.lineTo(-hw + 14, 130);
	ctx.lineTo(hw - 14, 130);
	ctx.lineTo(hw + 2, 14);
	ctx.closePath();
	ctx.fill();
	ctx.beginPath();
	ctx.ellipse(0, 22, hw + 8, 26, 0, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#8a7a6e';
	ctx.beginPath();
	ctx.ellipse(0, 2, hw, 16, 0, 0, TAU);
	ctx.fill();
	// Cone.
	ctx.fillStyle = '#7c6a5c';
	ctx.beginPath();
	ctx.moveTo(-hw + 12, 0);
	ctx.lineTo(-16, peak);
	ctx.lineTo(16, peak);
	ctx.lineTo(hw - 12, 0);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = '#5f5148';
	ctx.beginPath();
	ctx.moveTo(-2, peak);
	ctx.lineTo(16, peak);
	ctx.lineTo(hw - 12, 0);
	ctx.lineTo(20, 0);
	ctx.closePath();
	ctx.fill();
	// Crater mouth — colored by mood.
	const mood = v?.state ?? 'calm';
	ctx.fillStyle = mood === 'erupt' ? '#ff6a2a' : mood === 'warn' ? '#b0552f' : '#4a3f38';
	ctx.beginPath();
	ctx.ellipse(0, peak, 16, 6, 0, 0, TAU);
	ctx.fill();
	if (mood === 'erupt') {
		ctx.fillStyle = 'rgba(255,140,60,.35)';
		ctx.beginPath();
		ctx.ellipse(0, peak, 30, 14, 0, 0, TAU);
		ctx.fill();
	}
	ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, top: number }} rock
 * @param {boolean} ice
 */
function drawRock(ctx, rock, ice) {
	const x = rock.x;
	const topY = rock.top;
	const base = ROCK_BASE_Y - 27;
	ctx.fillStyle = ice ? '#b9d4e6' : '#7a838c';
	ctx.beginPath();
	ctx.moveTo(x - 26, base + 32);
	ctx.lineTo(x - 18, topY + 12);
	ctx.lineTo(x - 6, topY);
	ctx.lineTo(x + 8, topY + 5);
	ctx.lineTo(x + 20, topY + 18);
	ctx.lineTo(x + 26, base + 32);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = ice ? '#dceef9' : '#9aa3ac';
	ctx.beginPath();
	ctx.moveTo(x - 6, topY);
	ctx.lineTo(x + 8, topY + 5);
	ctx.lineTo(x + 1, topY + 20);
	ctx.lineTo(x - 11, topY + 15);
	ctx.closePath();
	ctx.fill();
}

/**
 * Spiky shells poking out of the water — clearly Not For Standing On.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} t
 */
function drawUrchin(ctx, x, t) {
	const bob = Math.sin(t / 500 + x) * 2;
	const y = WATER_Y - 4 + bob;
	ctx.save();
	ctx.translate(x, y);
	ctx.strokeStyle = '#3c2f4e';
	ctx.lineWidth = 3;
	for (let i = 0; i < 9; i++) {
		const a = (i / 9) * Math.PI - Math.PI;
		ctx.beginPath();
		ctx.moveTo(0, 4);
		ctx.lineTo(Math.cos(a) * 24, 4 + Math.sin(a) * 22);
		ctx.stroke();
	}
	ctx.fillStyle = '#584372';
	ctx.beginPath();
	ctx.ellipse(0, 4, 16, 11, 0, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#7a5f9a';
	ctx.beginPath();
	ctx.ellipse(-4, 1, 6, 4, 0, 0, TAU);
	ctx.fill();
	ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawCrabs(ctx, state) {
	const topY = WATER_Y - 30 - 8;
	for (const c of state.crabs) {
		const wig = Math.sin(state.timeMs / 120) * 2;
		ctx.save();
		ctx.translate(c.x, topY);
		ctx.scale(c.dir, 1);
		ctx.fillStyle = '#e2543a';
		ctx.beginPath();
		ctx.ellipse(0, 0, 11, 8, 0, 0, TAU);
		ctx.fill();
		// Claws.
		ctx.beginPath();
		ctx.arc(12, -4 + wig, 4.5, 0, TAU);
		ctx.fill();
		ctx.beginPath();
		ctx.arc(-10, -4 - wig, 3.5, 0, TAU);
		ctx.fill();
		// Legs.
		ctx.strokeStyle = '#b03a24';
		ctx.lineWidth = 2;
		for (const lx of [-6, 0, 6]) {
			ctx.beginPath();
			ctx.moveTo(lx, 5);
			ctx.lineTo(lx + 3, 9 + wig / 2);
			ctx.stroke();
		}
		// Eyes.
		ctx.fillStyle = '#2a211c';
		ctx.beginPath();
		ctx.arc(3, -6, 1.6, 0, TAU);
		ctx.fill();
		ctx.beginPath();
		ctx.arc(8, -6, 1.6, 0, TAU);
		ctx.fill();
		ctx.restore();
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {boolean} open
 */
function sharkBody(ctx, open) {
	ctx.fillStyle = '#bcc6ce';
	ctx.beginPath();
	ctx.moveTo(44, 3);
	ctx.quadraticCurveTo(0, 28, -44, 13);
	ctx.quadraticCurveTo(-18, 8, 44, 3);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = '#5e6a75';
	ctx.beginPath();
	ctx.moveTo(44, 0);
	ctx.quadraticCurveTo(6, -25, -32, -16);
	ctx.lineTo(-46, -11);
	ctx.lineTo(-60, -24);
	ctx.lineTo(-50, 0);
	ctx.lineTo(-60, 24);
	ctx.lineTo(-46, 11);
	ctx.quadraticCurveTo(-18, 7, 44, 0);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = '#4d5760';
	ctx.beginPath();
	ctx.moveTo(-8, -15);
	ctx.lineTo(2, -42);
	ctx.lineTo(14, -13);
	ctx.closePath();
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(10, 8);
	ctx.lineTo(3, 30);
	ctx.lineTo(24, 13);
	ctx.closePath();
	ctx.fill();
	ctx.strokeStyle = '#3f4850';
	ctx.lineWidth = 1.6;
	for (let i = 0; i < 3; i++) {
		ctx.beginPath();
		ctx.moveTo(20 + i * 4, -7);
		ctx.lineTo(18 + i * 4, 7);
		ctx.stroke();
	}
	if (open) {
		ctx.fillStyle = '#3a2230';
		ctx.beginPath();
		ctx.moveTo(44, 4);
		ctx.lineTo(18, 18);
		ctx.lineTo(40, 15);
		ctx.closePath();
		ctx.fill();
		ctx.fillStyle = '#fff';
		ctx.beginPath();
		for (let i = 0; i < 5; i++) {
			const tx = 40 - i * 5;
			ctx.moveTo(tx, 14);
			ctx.lineTo(tx - 2.5, 9);
			ctx.lineTo(tx - 5, 14);
		}
		ctx.closePath();
		ctx.fill();
	} else {
		ctx.strokeStyle = '#333b42';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(44, 6);
		ctx.lineTo(22, 11);
		ctx.stroke();
	}
	ctx.fillStyle = '#10161b';
	ctx.beginPath();
	ctx.arc(30, -5, 2.8, 0, TAU);
	ctx.fill();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('./state.js').Shark} s
 */
function drawShark(ctx, s) {
	if (s.state === 'lunge') {
		const rise = Math.sin(Math.min(1, s.t) * Math.PI) * 150;
		const tilt = (s.t - 0.5) * 1.3;
		const open = s.t > 0.28 && s.t < 0.62;
		ctx.fillStyle = 'rgba(255,255,255,.45)';
		ctx.beginPath();
		ctx.ellipse(s.x, WATER_Y, 36, 8, 0, 0, TAU);
		ctx.fill();
		ctx.save();
		ctx.translate(s.x, WATER_Y + 10 - rise);
		ctx.scale(s.face, 1);
		ctx.rotate(tilt);
		sharkBody(ctx, open);
		ctx.restore();
	} else {
		ctx.save();
		ctx.translate(s.x, WATER_Y + 20);
		ctx.scale(s.dir, 1);
		ctx.globalAlpha = 0.94;
		sharkBody(ctx, false);
		ctx.globalAlpha = 1;
		ctx.restore();
		ctx.strokeStyle = 'rgba(255,255,255,.45)';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(s.x - s.dir * 30, WATER_Y - 1);
		ctx.lineTo(s.x - s.dir * 54, WATER_Y - 1);
		ctx.stroke();
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {GameBody} b
 */
function drawItem(ctx, b) {
	ctx.save();
	ctx.translate(b.position.x, b.position.y);
	ctx.rotate(b.angle);
	const k = b.gKind;
	if (k === 'barrel') {
		const r = /** @type {number} */ (b.gR);
		ctx.fillStyle = '#9a6b3f';
		ctx.beginPath();
		ctx.arc(0, 0, r, 0, TAU);
		ctx.fill();
		ctx.strokeStyle = '#6f4a28';
		ctx.lineWidth = 3;
		ctx.beginPath();
		ctx.arc(0, 0, r, 0, TAU);
		ctx.stroke();
		ctx.strokeStyle = '#b9b9b9';
		ctx.lineWidth = 4;
		ctx.beginPath();
		ctx.moveTo(-r + 3, -6);
		ctx.lineTo(r - 3, -6);
		ctx.moveTo(-r + 3, 6);
		ctx.lineTo(r - 3, 6);
		ctx.stroke();
	} else {
		const w = /** @type {number} */ (b.gW);
		const h = /** @type {number} */ (b.gH);
		if (k === 'crate' || k === 'bigcrate') {
			ctx.fillStyle = '#b8854a';
			ctx.fillRect(-w / 2, -h / 2, w, h);
			ctx.strokeStyle = '#7c5526';
			ctx.lineWidth = 4;
			ctx.strokeRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
			ctx.beginPath();
			ctx.moveTo(-w / 2, -h / 2);
			ctx.lineTo(w / 2, h / 2);
			ctx.moveTo(w / 2, -h / 2);
			ctx.lineTo(-w / 2, h / 2);
			ctx.stroke();
		} else if (b.gIce) {
			ctx.fillStyle = k === 'floe' ? '#e2f3ff' : '#bfe0ff';
			ctx.fillRect(-w / 2, -h / 2, w, h);
			ctx.strokeStyle = '#8fbfe6';
			ctx.lineWidth = 3;
			ctx.strokeRect(-w / 2 + 1.5, -h / 2 + 1.5, w - 3, h - 3);
			ctx.strokeStyle = 'rgba(255,255,255,.9)';
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.moveTo(-w * 0.25, h * 0.3);
			ctx.lineTo(-w * 0.1, -h * 0.35);
			ctx.moveTo(w * 0.2, h * 0.35);
			ctx.lineTo(w * 0.32, -h * 0.2);
			ctx.stroke();
		} else {
			ctx.fillStyle = '#caa46a';
			ctx.fillRect(-w / 2, -h / 2, w, h);
			ctx.strokeStyle = '#8a6638';
			ctx.lineWidth = 2;
			ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
			for (let gx = -w / 2 + 16; gx < w / 2; gx += 20) {
				ctx.beginPath();
				ctx.moveTo(gx, -h / 2 + 2);
				ctx.lineTo(gx, h / 2 - 2);
				ctx.stroke();
			}
		}
	}
	ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawFish(ctx, state) {
	for (const f of state.fish) {
		if (!f.up) continue;
		const dir = f.p < 0.275 ? 1 : -1;
		ctx.save();
		ctx.translate(f.x, f.y);
		ctx.rotate(dir > 0 ? -0.5 : 0.5);
		ctx.fillStyle = '#f0883c';
		ctx.beginPath();
		ctx.ellipse(0, 0, 16, 9, 0, 0, TAU);
		ctx.fill();
		ctx.beginPath();
		ctx.moveTo(-16, 0);
		ctx.lineTo(-27, -9);
		ctx.lineTo(-27, 9);
		ctx.closePath();
		ctx.fill();
		ctx.fillStyle = '#fff';
		ctx.beginPath();
		ctx.arc(8, -2, 3, 0, TAU);
		ctx.fill();
		ctx.fillStyle = '#2a211c';
		ctx.beginPath();
		ctx.arc(9, -2, 1.5, 0, TAU);
		ctx.fill();
		ctx.restore();
	}
}

/**
 * Wind streaks across the sky during warn/gust phases.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} cx
 * @param {number} cy
 * @param {number} vw
 * @param {number} vh
 */
function drawWind(ctx, state, cx, cy, vw, vh) {
	const wind = state.level.wind;
	if (!wind || state.windState === 'calm') return;
	const gust = state.windState === 'gust';
	ctx.strokeStyle = gust ? 'rgba(255,255,255,.65)' : 'rgba(255,255,255,.3)';
	ctx.lineWidth = gust ? 3 : 2;
	const speed = gust ? 0.9 : 0.35;
	const count = gust ? 10 : 5;
	for (let i = 0; i < count; i++) {
		const span = vw + 200;
		let px = (i * 271 + state.timeMs * speed * wind.dir) % span;
		if (px < 0) px += span;
		const x = cx - 100 + px;
		const y = cy + 30 + ((i * 97) % Math.max(60, vh * 0.5));
		const len = gust ? 60 : 30;
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.quadraticCurveTo(x + len * 0.5 * wind.dir, y - 6, x + len * wind.dir, y);
		ctx.stroke();
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawPreview(ctx, state) {
	if (!state.charging || state.charging.cancel) return;
	const { pts, marker } = predict(state);
	if (pts.length < 2) return;
	const first = /** @type {{ x: number, y: number }} */ (pts[0]);
	ctx.save();
	ctx.lineCap = 'round';
	ctx.lineWidth = 6;
	ctx.strokeStyle = 'rgba(20,45,65,.45)';
	ctx.beginPath();
	ctx.moveTo(first.x, first.y);
	for (const p of pts) ctx.lineTo(p.x, p.y);
	ctx.stroke();
	const col = marker && marker.ok ? '#7ef0a0' : '#ff8a6a';
	ctx.setLineDash([6, 8]);
	ctx.lineWidth = 3.5;
	ctx.strokeStyle = col;
	ctx.beginPath();
	ctx.moveTo(first.x, first.y);
	for (const p of pts) ctx.lineTo(p.x, p.y);
	ctx.stroke();
	ctx.setLineDash([]);
	if (marker) {
		ctx.lineWidth = 4;
		ctx.strokeStyle = marker.ok ? '#3fae66' : '#ff5a3a';
		ctx.beginPath();
		ctx.ellipse(marker.x, marker.ok || marker.block ? marker.y : WATER_Y - 2, 20, 9, 0, 0, TAU);
		ctx.stroke();
		if (!marker.ok) {
			ctx.fillStyle = 'rgba(255,90,58,.18)';
			ctx.fill();
		}
	}
	ctx.restore();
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
function drawHamster(ctx, state) {
	const b = state.ham;
	if (!b) return;
	// Respawn grace: translucent blink so kids can see they're safe.
	if (state.invuln > 0 && Math.floor(state.timeMs / 120) % 2 === 0) {
		ctx.globalAlpha = 0.35;
	}
	ctx.save();
	ctx.translate(b.position.x, b.position.y);
	ctx.save();
	ctx.globalAlpha = 0.16;
	ctx.fillStyle = '#000';
	ctx.beginPath();
	ctx.ellipse(0, 18, 15, 4, 0, 0, TAU);
	ctx.fill();
	ctx.restore();
	// Backpack (behind the body).
	ctx.save();
	ctx.translate(-12, 3);
	ctx.fillStyle = '#e2683f';
	roundRect(ctx, -8, -11, 16, 22, 6);
	ctx.fill();
	ctx.fillStyle = '#c4502c';
	roundRect(ctx, -8, -2, 16, 8, 4);
	ctx.fill();
	ctx.fillStyle = '#f5b942';
	ctx.beginPath();
	ctx.arc(0, -13, 3, 0, TAU);
	ctx.fill();
	ctx.restore();
	// Feet + tail.
	ctx.fillStyle = '#e7b98e';
	ctx.beginPath();
	ctx.ellipse(-5, 16, 5, 3.3, 0, 0, TAU);
	ctx.fill();
	ctx.beginPath();
	ctx.ellipse(9, 16, 5, 3.3, 0, 0, TAU);
	ctx.fill();
	ctx.beginPath();
	ctx.arc(-13, 7, 3, 0, TAU);
	ctx.fill();
	// Body.
	ctx.fillStyle = '#f3dcb6';
	ctx.beginPath();
	ctx.ellipse(1, 6, 13, 12, 0, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#fcefd6';
	ctx.beginPath();
	ctx.ellipse(3, 8, 8, 9, 0, 0, TAU);
	ctx.fill();
	// Shoulder strap + near arm.
	ctx.strokeStyle = '#c4502c';
	ctx.lineWidth = 2.4;
	ctx.beginPath();
	ctx.moveTo(-5, -3);
	ctx.quadraticCurveTo(5, 1, 8, 11);
	ctx.stroke();
	ctx.fillStyle = '#f3dcb6';
	ctx.beginPath();
	ctx.ellipse(12, 7, 3.6, 5, 0.4, 0, TAU);
	ctx.fill();
	// Head.
	ctx.beginPath();
	ctx.arc(4, -8, 11, 0, TAU);
	ctx.fill();
	// Ears.
	ctx.beginPath();
	ctx.arc(-1, -17, 5, 0, TAU);
	ctx.fill();
	ctx.beginPath();
	ctx.arc(11, -17, 5, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#e7a98e';
	ctx.beginPath();
	ctx.arc(-1, -17, 2.5, 0, TAU);
	ctx.fill();
	ctx.beginPath();
	ctx.arc(11, -17, 2.5, 0, TAU);
	ctx.fill();
	// Cheek, eye, nose.
	ctx.fillStyle = '#fcefd6';
	ctx.beginPath();
	ctx.ellipse(9, -5, 5, 4, 0, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#2a211c';
	ctx.beginPath();
	ctx.arc(8, -9, 2.4, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#fff';
	ctx.beginPath();
	ctx.arc(8.8, -9.8, 0.8, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#e08a9a';
	ctx.beginPath();
	ctx.arc(15, -6, 2.2, 0, TAU);
	ctx.fill();
	ctx.restore();
	ctx.globalAlpha = 1;
}
