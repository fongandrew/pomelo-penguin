/**
 * The gameplay controller: level start/restart, charge-and-jump verbs, the
 * per-frame update (physics → hazards → checkpoints → win/lose), and the
 * kid-friendly soft-lose flow — falling in never ends the run, it just puts
 * the hamster back on the last island he reached.
 */

import { CHARGE_TIME, DROWN_DEPTH, H, INVULN_MS, JUMP_VX, JUMP_VY, WATER_Y } from './constants.js';
import {
	applyCurrent,
	applyWaveWash,
	updateCrabs,
	updateFish,
	updateSharks,
	updateVolcanoes,
	updateWind,
} from './hazards.js';
import { LEVELS } from './levels.js';
import { matter } from './matter.js';
import { applyBuoyancy, calibrateGravity, updateGround, waterYAt } from './physics.js';
import { pinnedCamY } from './state.js';
import { buildWorld, islandPerch } from './world.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Mode} Mode */
/** @typedef {import('./ui.js').Effects} Effects */
/** @typedef {import('./matter.js').GameBody} GameBody */

/**
 * @param {number} a
 * @param {number} b
 * @param {number} t
 */
const lerp = (a, b, t) => a + (b - a) * t;

/** @param {State} state */
export function grounded(state) {
	return state.coyote > 0;
}

/**
 * Clamp camera to the world; shared by input (pan/zoom) and the follow cam.
 *
 * @param {State} state
 * @param {number} x
 */
export function clampCamX(state, x) {
	return Math.max(0, Math.min(state.level.worldW - state.view.w / state.cam.z, x));
}

/**
 * @param {State} state
 * @param {number} y
 */
export function clampCamY(state, y) {
	const pinned = pinnedCamY(state);
	if (pinned !== null) return pinned;
	return Math.max(0, Math.min(H - state.view.h / state.cam.z, y));
}

/**
 * Begin charging a jump (hold ‹ or ›). `btn` is kept so ui can fill it.
 *
 * @param {State} state
 * @param {number} dir
 * @param {HTMLElement | null} btn
 * @param {number} now
 */
export function startCharge(state, dir, btn, now) {
	state.charging = { dir, btn, start: now, c: 0, cancel: false };
}

/**
 * Release the charge: jump unless cancelled.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function endCharge(state, effects) {
	const c = state.charging;
	if (!c) return;
	if (c.btn) effects.setChargeFill(c.btn, 0, false);
	state.charging = null;
	if (!c.cancel) doJump(state, effects, c.c, c.dir);
}

/**
 * @param {State} state
 * @param {Effects} effects
 * @param {number} c Charge 0..1.
 * @param {number} dir
 */
export function doJump(state, effects, c, dir) {
	const { Body } = matter();
	if (!grounded(state) || !state.ham) return;
	effects.hideHint();
	state.coyote = 0;
	Body.setVelocity(state.ham, {
		x: dir * lerp(JUMP_VX[0], JUMP_VX[1], c),
		y: -lerp(JUMP_VY[0], JUMP_VY[1], c),
	});
	state.cam.follow = true;
	effects.play('jump');
}

/**
 * Start (or restart) a level: rebuild the world and enter play mode.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {number} index
 */
export function selectLevel(state, effects, index) {
	const level = LEVELS[index];
	if (!level) return;
	state.levelIndex = index;
	state.level = level;
	buildWorld(state);
	state.mode = 'play';
	effects.setLevelLabel(level.label);
	effects.buildTray(state);
	effects.hideOverlays();
	effects.showHint();
	effects.toast(level.intro, 4200);
}

/**
 * @param {State} state
 * @param {Effects} effects
 */
export function restartLevel(state, effects) {
	selectLevel(state, effects, state.levelIndex);
}

/**
 * Soft lose: splash, a toast that says what happened, then respawn on the
 * checkpoint island with a grace blink. The run never ends.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {string} title
 * @param {string} msg
 * @param {import('./audio.js').SoundName} [sound]
 */
export function loseSoft(state, effects, title, msg, sound = 'splash') {
	const { Body } = matter();
	const ham = state.ham;
	if (!ham || state.mode !== 'play') return;
	splash(state, ham.position.x, waterYAt(state.level, state.timeMs, ham.position.x) - 4);
	effects.play(sound);
	effects.toast(`${title} ${msg}`, 2600);
	const perch = islandPerch(state, state.checkpoint);
	Body.setPosition(ham, perch);
	Body.setVelocity(ham, { x: 0, y: 0 });
	state.touching.clear();
	state.coyote = 0;
	state.invuln = INVULN_MS;
	state.cam.follow = true;
	// Any in-flight interaction is void after a respawn.
	state.charging = null;
	state.drag = null;
}

/**
 * @param {State} state
 * @param {Effects} effects
 */
export function win(state, effects) {
	if (state.mode !== 'play' || !state.ham) return;
	state.mode = 'won';
	const { x, y } = state.ham.position;
	const colors = ['#ffd34e', '#ff7aa2', '#6ad0ff', '#7ef0a0'];
	for (let i = 0; i < 60; i++) {
		state.sparkles.push({
			x,
			y: y - 30,
			vx: (state.rng() - 0.5) * 8,
			vy: -4 - state.rng() * 5,
			life: 1,
			c: /** @type {string} */ (colors[i % 4]),
		});
	}
	effects.play('win');
	effects.showEndCard(state);
}

/**
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @param {string} [c]
 */
export function splash(state, x, y, c) {
	for (let i = 0; i < 16; i++) {
		state.particles.push({
			x,
			y,
			vx: (state.rng() - 0.5) * 4.5,
			vy: -2 - state.rng() * 3.5,
			life: 1,
			c: c || '#cdecff',
		});
	}
}

/**
 * One simulation step. `dt` is the real frame delta in ms (capped by the
 * loop); the Matter step itself is a fixed 16.666ms like the POC.
 *
 * @param {State} state
 * @param {number} dt
 * @param {number} now
 * @param {Effects} effects
 */
export function update(state, dt, now, effects) {
	const { Engine } = matter();
	if (state.mode !== 'play' || !state.engine || !state.ham) return;
	const ham = state.ham;

	if (state.charging) {
		// Aim-drags set their own charge from drag distance (input.js).
		if (!state.charging.aim) {
			state.charging.c = Math.min(1, (now - state.charging.start) / CHARGE_TIME);
		}
		if (state.charging.btn) {
			effects.setChargeFill(state.charging.btn, state.charging.c, state.charging.cancel);
		}
	}

	applyBuoyancy(state);
	updateWind(state);
	applyCurrent(state);
	applyWaveWash(state);
	Engine.update(state.engine, 16.666);
	glueDrag(state);

	updateGround(state, dt);
	calibrateGravity(state);
	state.timeMs += dt;
	if (state.invuln > 0) state.invuln -= dt;

	// Camera follow.
	const cam = state.cam;
	if (cam.follow) {
		const tgt = clampCamX(state, ham.position.x - (state.view.w / cam.z) * 0.42);
		cam.x += (tgt - cam.x) * Math.min(1, dt / 140);
		if (cam.z > 1.02) {
			const tgy = clampCamY(state, ham.position.y - (state.view.h / cam.z) * 0.55);
			cam.y += (tgy - cam.y) * Math.min(1, dt / 140);
		}
	}

	// Hazards.
	const events = [
		updateSharks(state, dt),
		updateFish(state),
		updateCrabs(state, dt),
		updateVolcanoes(state),
	];
	for (const ev of events) {
		if (!ev) continue;
		if (ev.type === 'lose') {
			loseSoft(state, effects, ev.title, ev.msg);
			return;
		}
		// Crab pinch: retreat one island — respawning onto the same crab would
		// be pinch purgatory, so the checkpoint rolls back past its island.
		state.checkpoint = fallbackIsland(state, ev.island ?? state.checkpoint);
		loseSoft(state, effects, ev.title, ev.msg, 'ouch');
		return;
	}

	// Contacts that end the frame: the finish flag (any touch) and urchins.
	for (const b of state.touching) {
		if (b.gFinish) {
			win(state, effects);
			return;
		}
		if (b.gUrchin && state.invuln <= 0) {
			loseSoft(state, effects, 'Yowch!', 'Those shells are too spiky to stand on!');
			return;
		}
	}

	// Checkpoints + win by position: standing on ANYTHING over an island's
	// footprint counts — including a crate stacked on a crab island.
	if (state.touching.size > 0 && ham.velocity.y > -0.5 && ham.position.y < WATER_Y) {
		const last = state.level.islands.length - 1;
		state.level.islands.forEach((isle, i) => {
			if (Math.abs(ham.position.x - isle.x) > isle.hw + 10) return;
			if (i === last) {
				win(state, effects);
			} else if (i > state.checkpoint && !isle.volcano) {
				state.checkpoint = i;
				effects.play('checkpoint');
				effects.toast('Checkpoint! 🚩', 1800);
			}
		});
		if (/** @type {Mode} */ (state.mode) !== 'play') return;
	}

	// Fell in?
	const surface = waterYAt(state.level, state.timeMs, ham.position.x);
	if (ham.position.y > surface + DROWN_DEPTH) {
		loseSoft(state, effects, 'Splash!', 'The hamster fell in the ocean.');
		return;
	}

	// Eruption feedback particles.
	for (const v of state.volcanoes) {
		const isle = state.level.islands[v.island];
		if (!isle) continue;
		if (v.state === 'warn' && state.rng() < 0.3) {
			state.particles.push({
				x: isle.x + (state.rng() - 0.5) * 16,
				y: WATER_Y - 96,
				vx: (state.rng() - 0.5) * 0.6,
				vy: -0.8 - state.rng(),
				life: 1,
				c: 'rgba(120,120,120,.8)',
			});
		} else if (v.state === 'erupt' && state.rng() < 0.7) {
			state.particles.push({
				x: isle.x + (state.rng() - 0.5) * 20,
				y: WATER_Y - 98,
				vx: (state.rng() - 0.5) * 5,
				vy: -4 - state.rng() * 4,
				life: 1,
				c: state.rng() < 0.5 ? '#ff7a3c' : '#ffd34e',
			});
		}
	}

	// Particles + ambient drift.
	for (const p of state.particles) {
		p.x += p.vx;
		p.y += p.vy;
		p.vy += 0.18;
		p.life -= dt / 700;
	}
	state.particles = state.particles.filter((p) => p.life > 0);
	for (const s of state.sparkles) {
		s.x += s.vx;
		s.y += s.vy;
		s.vy += 0.12;
		s.life -= dt / 900;
	}
	state.sparkles = state.sparkles.filter((s) => s.life > 0);
	const snow = state.level.theme.ambient === 'snow';
	for (const a of state.ambient) {
		if (snow) {
			a.y += a.v;
			a.x += Math.sin((state.timeMs / 900) * a.s + a.s * 7) * 0.3;
			if (a.y > WATER_Y) a.y = -10;
		} else {
			a.x += a.dir * a.v;
			if (a.x < -20) a.x = state.level.worldW + 20;
			if (a.x > state.level.worldW + 20) a.x = -20;
		}
	}
}

/**
 * The nearest safe (non-volcano) island strictly before `island`, clamped to
 * the current checkpoint — where a crab pinch sends the hamster back to.
 *
 * @param {State} state
 * @param {number} island
 * @returns {number}
 */
export function fallbackIsland(state, island) {
	let i = Math.min(state.checkpoint, island - 1);
	while (i > 0) {
		const isle = state.level.islands[i];
		if (isle && !isle.volcano) break;
		i--;
	}
	return Math.max(0, i);
}

/**
 * Keep a held item pinned to the pointer target every frame.
 *
 * @param {State} state
 */
export function glueDrag(state) {
	const { Body } = matter();
	const d = state.drag;
	if (!d) return;
	Body.setPosition(d.b, { x: d.tx, y: d.ty });
	Body.setVelocity(d.b, { x: 0, y: 0 });
	Body.setAngularVelocity(d.b, 0);
}
