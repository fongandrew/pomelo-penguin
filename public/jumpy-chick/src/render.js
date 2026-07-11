/**
 * All canvas drawing. `draw(ctx, state, now)` paints one frame in back-to-front
 * order (sky → clouds → platforms → water → enemies → tumbling enemies →
 * particles → chick). Every helper is read-only against state; the animation
 * clock is threaded in as `now` (instead of calling performance.now() inside the
 * draw helpers) so rendered frames are deterministic.
 */

import { PHASE } from './constants.js';
import { waterY } from './view.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Platform} Platform */
/** @typedef {import('./state.js').Enemy} Enemy */

/**
 * Paint one full frame.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} now Animation clock in ms (performance.now()-style).
 */
export function draw(ctx, state, now) {
	drawSky(ctx, state);
	drawClouds(ctx, state);
	for (const p of state.platforms) drawPlatform(ctx, state, p);
	// Water drawn with slight transparency where it overlaps platforms.
	ctx.save();
	ctx.globalAlpha = 0.85;
	drawWater(ctx, state, now);
	ctx.restore();
	// Enemies sit on top of platforms (above the water layer).
	for (const p of state.platforms) if (p.enemy) drawEnemy(ctx, state, p.enemy);
	// Stomped enemies tumble through the air on their way into the water.
	for (const e of state.dyingEnemies) {
		ctx.save();
		const cx = e.x - state.cameraX;
		const cy = e.y - e.h / 2;
		ctx.translate(cx, cy);
		ctx.rotate(e.rot);
		ctx.translate(-cx, -cy);
		drawEnemy(ctx, state, e);
		ctx.restore();
	}
	drawBubbles(ctx, state);
	drawSplashes(ctx, state);
	drawFeathers(ctx, state);
	drawChick(ctx, state, now);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawSky(ctx, state) {
	const { w: W, h: H } = state.view;
	const grd = ctx.createLinearGradient(0, 0, 0, H);
	grd.addColorStop(0, '#a8e0ff');
	grd.addColorStop(0.6, '#cdebff');
	grd.addColorStop(1, '#f7e9b3');
	ctx.fillStyle = grd;
	ctx.fillRect(0, 0, W, H);

	// Sun
	ctx.fillStyle = '#fff3a8';
	ctx.beginPath();
	ctx.arc(W - 80, 100, 50, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = '#ffeb6e';
	ctx.beginPath();
	ctx.arc(W - 80, 100, 38, 0, Math.PI * 2);
	ctx.fill();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} scale
 */
function drawCloud(ctx, x, y, scale) {
	ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
	ctx.beginPath();
	ctx.arc(x, y, 22 * scale, 0, Math.PI * 2);
	ctx.arc(x + 24 * scale, y - 8 * scale, 26 * scale, 0, Math.PI * 2);
	ctx.arc(x + 50 * scale, y, 22 * scale, 0, Math.PI * 2);
	ctx.arc(x + 28 * scale, y + 10 * scale, 24 * scale, 0, Math.PI * 2);
	ctx.fill();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawClouds(ctx, state) {
	for (const c of state.clouds) drawCloud(ctx, c.x, c.y, c.scale);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} now
 */
function drawWater(ctx, state, now) {
	const { w: W, h: H } = state.view;
	const wy = waterY(state);
	const grd = ctx.createLinearGradient(0, wy, 0, H);
	grd.addColorStop(0, '#5cb8e6');
	grd.addColorStop(1, '#2d7fb8');
	ctx.fillStyle = grd;
	ctx.fillRect(0, wy, W, H - wy);

	// Wavy highlights
	ctx.strokeStyle = 'rgba(255,255,255,0.45)';
	ctx.lineWidth = 3;
	ctx.lineCap = 'round';
	const t = now / 1000;
	for (let i = 0; i < 5; i++) {
		const yy = wy + 14 + i * 22;
		ctx.beginPath();
		const offset = (state.cameraX * 0.3 + t * 20 + i * 30) % 60;
		for (let x = -offset; x < W + 60; x += 60) {
			ctx.moveTo(x, yy);
			ctx.quadraticCurveTo(x + 15, yy - 4, x + 30, yy);
		}
		ctx.stroke();
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {Platform} p
 */
function drawPlatform(ctx, state, p) {
	const x = p.x - state.cameraX;
	const y = p.top;
	const w = p.w;
	const wy = waterY(state);

	// Underwater part (dirt going into water)
	ctx.fillStyle = '#8b5a2b';
	ctx.beginPath();
	ctx.moveTo(x + 8, y + 14);
	ctx.lineTo(x + w - 8, y + 14);
	ctx.lineTo(x + w - 18, wy + 6);
	ctx.lineTo(x + 18, wy + 6);
	ctx.closePath();
	ctx.fill();

	// Dirt body
	ctx.fillStyle = '#b87a3d';
	ctx.beginPath();
	ctx.moveTo(x, y + 8);
	ctx.lineTo(x + w, y + 8);
	ctx.lineTo(x + w - 6, y + 30);
	ctx.lineTo(x + 6, y + 30);
	ctx.closePath();
	ctx.fill();

	// Grass top — rounded
	ctx.fillStyle = '#7ed957';
	ctx.beginPath();
	ctx.moveTo(x, y + 12);
	ctx.quadraticCurveTo(x, y, x + 14, y);
	ctx.lineTo(x + w - 14, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + 12);
	ctx.lineTo(x + w, y + 14);
	ctx.lineTo(x, y + 14);
	ctx.closePath();
	ctx.fill();

	// Grass highlight
	ctx.fillStyle = '#a3e878';
	ctx.beginPath();
	ctx.moveTo(x + 4, y + 6);
	ctx.quadraticCurveTo(x + 4, y + 2, x + 14, y + 2);
	ctx.lineTo(x + w * 0.4, y + 2);
	ctx.lineTo(x + w * 0.4 - 4, y + 5);
	ctx.lineTo(x + 8, y + 5);
	ctx.closePath();
	ctx.fill();

	// Little grass tufts — more blades on wider islands, evenly spaced
	ctx.fillStyle = '#5fb83c';
	const tufts = Math.max(3, Math.round(w / 24));
	for (let i = 1; i <= tufts; i++) {
		const gx = x + (w / (tufts + 1)) * i;
		ctx.beginPath();
		ctx.moveTo(gx - 4, y);
		ctx.lineTo(gx, y - 6);
		ctx.lineTo(gx + 4, y);
		ctx.closePath();
		ctx.fill();
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} now
 */
function drawChick(ctx, state, now) {
	const { chick } = state;
	const cx = chick.x - state.cameraX;
	const cy = chick.y;
	ctx.save();
	ctx.translate(cx, cy);
	ctx.rotate(chick.rotation);

	// Shadow on ground
	ctx.restore();
	if (chick.onGround) {
		ctx.fillStyle = 'rgba(0,0,0,0.15)';
		ctx.beginPath();
		ctx.ellipse(cx, cy + chick.r + 2, chick.r * 0.9, 4, 0, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.save();
	ctx.translate(cx, cy);
	ctx.rotate(chick.rotation);

	const r = chick.r;

	// Damage blink — flicker the whole chick in and out after a hit
	if (chick.hitFlash > 0 && Math.floor(chick.hitFlash * 20) % 2 === 1) {
		ctx.globalAlpha = 0.25;
	}

	// Body — lifted a couple px off the ground line (local y = r) so the
	// feet can visibly stick out below the belly.
	ctx.fillStyle = '#ffd83d';
	ctx.beginPath();
	ctx.ellipse(0, 2, r * 0.95, r * 0.85, 0, 0, Math.PI * 2);
	ctx.fill();

	// Head
	ctx.fillStyle = '#ffe14d';
	ctx.beginPath();
	ctx.arc(2, -r * 0.5, r * 0.75, 0, Math.PI * 2);
	ctx.fill();

	// Wing — flaps when jumping
	const wingAngle = chick.flapTime > 0 ? -0.8 + Math.sin(now / 50) * 0.3 : -0.2;
	ctx.save();
	ctx.translate(-4, 2);
	ctx.rotate(wingAngle);
	ctx.fillStyle = '#ffc814';
	ctx.beginPath();
	ctx.ellipse(0, 0, r * 0.45, r * 0.3, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();

	// Eye
	ctx.fillStyle = '#fff';
	ctx.beginPath();
	ctx.arc(8, -r * 0.55, 6, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = '#222';
	if (state.phase === PHASE.OVER) {
		// X eyes
		ctx.strokeStyle = '#222';
		ctx.lineWidth = 2.5;
		ctx.lineCap = 'round';
		ctx.beginPath();
		ctx.moveTo(5, -r * 0.55 - 3);
		ctx.lineTo(11, -r * 0.55 + 3);
		ctx.moveTo(11, -r * 0.55 - 3);
		ctx.lineTo(5, -r * 0.55 + 3);
		ctx.stroke();
	} else {
		ctx.beginPath();
		ctx.arc(9, -r * 0.55, 3, 0, Math.PI * 2);
		ctx.fill();
		// sparkle
		ctx.fillStyle = '#fff';
		ctx.beginPath();
		ctx.arc(10, -r * 0.55 - 1, 1, 0, Math.PI * 2);
		ctx.fill();
	}

	// Beak
	ctx.fillStyle = '#ff8a1f';
	ctx.beginPath();
	ctx.moveTo(r * 0.7, -r * 0.4);
	ctx.lineTo(r * 1.1, -r * 0.3);
	ctx.lineTo(r * 0.7, -r * 0.2);
	ctx.closePath();
	ctx.fill();

	// Feet — only when on ground. The ground line is at local y = r (physics
	// rests the chick at platform top - r); plant the feet a hair past it so
	// they poke below the belly and visibly nestle into the grass. While
	// running the feet scissor fore/aft, lifting on the forward (recovery)
	// swing and staying planted on the backward (stance) swing.
	if (chick.onGround) {
		ctx.fillStyle = '#ff8a1f';
		const running = chick.vx !== 0;
		const stride = now / 55;
		for (let i = 0; i < 2; i++) {
			const side = i === 0 ? -1 : 1;
			const phase = stride + i * Math.PI;
			const swing = running ? Math.sin(phase) : 0;
			const lift = running ? Math.max(0, Math.cos(phase)) * 3 : 0;
			ctx.save();
			// Stance ±7 with ±4 swing keeps the feet from overlapping into
			// one blob at the middle of the stride.
			ctx.translate(side * 7 + swing * 4, r - 1 - lift);
			ctx.rotate(swing * 0.35);
			ctx.beginPath();
			ctx.ellipse(0, 0, 4, 3, 0, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
		}
	}

	ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {Enemy} e
 */
function drawEnemy(ctx, state, e) {
	const ex = e.x - state.cameraX;
	const ey = e.y; // platform top
	if (e.type === 'crab') {
		// Body — red oval
		const bob = Math.sin(e.anim * 8) * 1.5;
		const cy = ey - e.h / 2 + bob;
		// Shadow
		ctx.fillStyle = 'rgba(0,0,0,0.15)';
		ctx.beginPath();
		ctx.ellipse(ex, ey - 1, e.w / 2, 3, 0, 0, Math.PI * 2);
		ctx.fill();
		// Legs (little curves under the body)
		ctx.strokeStyle = '#c92828';
		ctx.lineWidth = 2.5;
		ctx.lineCap = 'round';
		const legPhase = e.anim * 12;
		for (let i = 0; i < 3; i++) {
			const lx = ex - 10 + i * 10;
			const wobble = Math.sin(legPhase + i) * 2;
			ctx.beginPath();
			ctx.moveTo(lx, cy + 4);
			ctx.lineTo(lx - 4, ey + wobble);
			ctx.moveTo(lx, cy + 4);
			ctx.lineTo(lx + 4, ey - wobble);
			ctx.stroke();
		}
		// Body
		ctx.fillStyle = '#e63946';
		ctx.beginPath();
		ctx.ellipse(ex, cy, e.w / 2, e.h / 2, 0, 0, Math.PI * 2);
		ctx.fill();
		// Body highlight
		ctx.fillStyle = '#ff6b6b';
		ctx.beginPath();
		ctx.ellipse(ex - 4, cy - 3, e.w / 3, e.h / 4, 0, 0, Math.PI * 2);
		ctx.fill();
		// Claws — direction depends on vx
		const dir = e.vx >= 0 ? 1 : -1;
		ctx.fillStyle = '#c92828';
		ctx.beginPath();
		ctx.ellipse(ex + dir * (e.w / 2 + 4), cy - 2, 6, 5, dir * 0.4, 0, Math.PI * 2);
		ctx.fill();
		ctx.beginPath();
		ctx.ellipse(ex - dir * (e.w / 2 + 4), cy - 2, 6, 5, -dir * 0.4, 0, Math.PI * 2);
		ctx.fill();
		// Eyes — two stalks
		ctx.strokeStyle = '#c92828';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(ex - 4, cy - e.h / 2 + 2);
		ctx.lineTo(ex - 4, cy - e.h / 2 - 4);
		ctx.moveTo(ex + 4, cy - e.h / 2 + 2);
		ctx.lineTo(ex + 4, cy - e.h / 2 - 4);
		ctx.stroke();
		ctx.fillStyle = '#fff';
		ctx.beginPath();
		ctx.arc(ex - 4, cy - e.h / 2 - 5, 2.5, 0, Math.PI * 2);
		ctx.arc(ex + 4, cy - e.h / 2 - 5, 2.5, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = '#000';
		ctx.beginPath();
		ctx.arc(ex - 4, cy - e.h / 2 - 5, 1.2, 0, Math.PI * 2);
		ctx.arc(ex + 4, cy - e.h / 2 - 5, 1.2, 0, Math.PI * 2);
		ctx.fill();
	} else if (e.type === 'cat') {
		const dir = e.vx >= 0 ? 1 : -1;
		const cy = ey - e.h / 2;
		const breath = Math.sin(e.anim * 3) * 1;
		// Shadow
		ctx.fillStyle = 'rgba(0,0,0,0.15)';
		ctx.beginPath();
		ctx.ellipse(ex, ey - 1, e.w / 2 + 2, 3, 0, 0, Math.PI * 2);
		ctx.fill();
		// Tail — wags
		const tailAngle = Math.sin((e.tailWag ?? 0) * 4) * 0.4;
		ctx.save();
		ctx.translate(ex - dir * (e.w / 2 - 2), cy + 2);
		ctx.rotate(-dir * (0.5 + tailAngle));
		ctx.strokeStyle = '#555';
		ctx.lineWidth = 5;
		ctx.lineCap = 'round';
		ctx.beginPath();
		ctx.moveTo(0, 0);
		ctx.quadraticCurveTo(-dir * 8, -8, -dir * 12, -18);
		ctx.stroke();
		ctx.restore();
		// Body
		ctx.fillStyle = '#555';
		ctx.beginPath();
		ctx.ellipse(ex, cy + 2 + breath, e.w / 2, e.h / 2 - 2, 0, 0, Math.PI * 2);
		ctx.fill();
		// Head
		ctx.beginPath();
		ctx.arc(ex + dir * (e.w / 4), cy - e.h / 3, e.h / 2 - 1, 0, Math.PI * 2);
		ctx.fill();
		// Ears
		ctx.beginPath();
		ctx.moveTo(ex + dir * (e.w / 4) - 8, cy - e.h / 3 - 6);
		ctx.lineTo(ex + dir * (e.w / 4) - 5, cy - e.h / 3 - 14);
		ctx.lineTo(ex + dir * (e.w / 4) - 1, cy - e.h / 3 - 8);
		ctx.closePath();
		ctx.fill();
		ctx.beginPath();
		ctx.moveTo(ex + dir * (e.w / 4) + 8, cy - e.h / 3 - 6);
		ctx.lineTo(ex + dir * (e.w / 4) + 5, cy - e.h / 3 - 14);
		ctx.lineTo(ex + dir * (e.w / 4) + 1, cy - e.h / 3 - 8);
		ctx.closePath();
		ctx.fill();
		// Inner ear pink
		ctx.fillStyle = '#ff9eb1';
		ctx.beginPath();
		ctx.arc(ex + dir * (e.w / 4) - 5, cy - e.h / 3 - 9, 1.5, 0, Math.PI * 2);
		ctx.arc(ex + dir * (e.w / 4) + 5, cy - e.h / 3 - 9, 1.5, 0, Math.PI * 2);
		ctx.fill();
		// Eyes — glowing green/yellow
		ctx.fillStyle = '#ffe14d';
		const eyeY = cy - e.h / 3 - 1;
		ctx.beginPath();
		ctx.ellipse(ex + dir * (e.w / 4) - 4, eyeY, 2.5, 3, 0, 0, Math.PI * 2);
		ctx.ellipse(ex + dir * (e.w / 4) + 4, eyeY, 2.5, 3, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = '#000';
		ctx.beginPath();
		ctx.ellipse(ex + dir * (e.w / 4) - 4, eyeY, 0.8, 2.5, 0, 0, Math.PI * 2);
		ctx.ellipse(ex + dir * (e.w / 4) + 4, eyeY, 0.8, 2.5, 0, 0, Math.PI * 2);
		ctx.fill();
		// Nose
		ctx.fillStyle = '#ff9eb1';
		ctx.beginPath();
		ctx.moveTo(ex + dir * (e.w / 4 + 6), eyeY + 5);
		ctx.lineTo(ex + dir * (e.w / 4 + 9), eyeY + 5);
		ctx.lineTo(ex + dir * (e.w / 4 + 7.5), eyeY + 7);
		ctx.closePath();
		ctx.fill();
		// Legs (little stubs)
		ctx.fillStyle = '#555';
		ctx.beginPath();
		ctx.ellipse(ex - e.w / 3, ey - 1, 3, 3, 0, 0, Math.PI * 2);
		ctx.ellipse(ex + e.w / 3, ey - 1, 3, 3, 0, 0, Math.PI * 2);
		ctx.fill();
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawBubbles(ctx, state) {
	ctx.fillStyle = 'rgba(255,255,255,0.7)';
	for (const b of state.bubbles) {
		ctx.beginPath();
		ctx.arc(b.x - state.cameraX, b.y, b.r * b.life, 0, Math.PI * 2);
		ctx.fill();
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawSplashes(ctx, state) {
	ctx.fillStyle = '#a8e0ff';
	for (const s of state.splashes) {
		ctx.globalAlpha = Math.max(0, s.life);
		ctx.beginPath();
		ctx.arc(s.x - state.cameraX, s.y, s.size, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.globalAlpha = 1;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 */
function drawFeathers(ctx, state) {
	for (const f of state.feathers) {
		ctx.save();
		ctx.globalAlpha = Math.max(0, f.life);
		ctx.translate(f.x - state.cameraX, f.y);
		ctx.rotate(f.rot);
		ctx.fillStyle = '#ffd83d';
		ctx.beginPath();
		ctx.ellipse(0, 0, 8, 4, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();
	}
	ctx.globalAlpha = 1;
}
