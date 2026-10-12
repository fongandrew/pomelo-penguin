/**
 * Game rules and the fixed-step update. Verbs here (startRace, startCharge,
 * endCharge, doJump, search/grab/take, bonk) are what both the player's input
 * and the CPU rival's intents go through, so a networked opponent can drive a
 * runner with the exact same calls.
 */

import { think } from './ai.js';
import { canTake, drop, pickUp, searchSpot, take } from './carrot.js';
import {
	CHARGE_TIME,
	COUNTDOWN_MS,
	GROUND_Y,
	HURT_MS,
	INVULN_MS,
	REACH,
	START_X,
	STEP_MS,
} from './constants.js';
import { dropX, generateCourse, respawnX } from './course.js';
import { hitTest, jumpVelocity, step } from './physics.js';
import { mulberry32 } from './rng.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Runner} Runner */
/** @typedef {import('./state.js').RaceMode} RaceMode */
/** @typedef {import('./bunny.js').Look} Look */
/** @typedef {import('./ui.js').Effects} Effects */

/**
 * Fixed-step accumulator. Kept outside `State` on purpose — it's loop
 * plumbing, not game state — but per-state so tests can run several states.
 *
 * @type {WeakMap<State, number>}
 */
const accum = new WeakMap();

/**
 * @param {number} id
 * @param {string} name
 * @param {Look} look
 * @param {number} x
 * @param {(() => number) | null} aiRng
 * @returns {Runner}
 */
export function makeRunner(id, name, look, x, aiRng) {
	return {
		id,
		name,
		look,
		x,
		y: GROUND_Y,
		vx: 0,
		vy: 0,
		grounded: true,
		facing: 1,
		charge: null,
		hurtMs: 0,
		hurtKind: '',
		hurtOb: -1,
		invulnMs: 0,
		landMs: 0,
		ai: aiRng ? { wait: 600, takeTimer: 0, rng: aiRng } : null,
	};
}

/**
 * Build a fresh race on `seed` and start the countdown.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {RaceMode} raceMode
 * @param {number} seed
 * @param {Look} rivalLook
 */
export function startRace(state, effects, raceMode, seed, rivalLook) {
	state.raceMode = raceMode;
	state.seed = seed;
	state.course = generateCourse(seed);
	state.t = 0;
	state.countdownMs = COUNTDOWN_MS;
	state.mode = 'countdown';
	state.result = null;
	state.warnedFinish = false;
	state.particles = [];
	state.carrot = { at: 'hidden', x: 0, holder: -1, guard: 0 };
	state.spots = state.course.spots.map(() => ({ searched: false, rustleMs: 0 }));
	state.runners = [makeRunner(0, 'You', state.look, START_X, null)];
	if (raceMode === 'rival') {
		// The rival starts a hair behind so it's drawn just behind the player.
		state.runners.push(
			makeRunner(1, 'Rival', rivalLook, START_X - 24, mulberry32(seed ^ 0x9e37)),
		);
	}
	accum.set(state, 0);
	state.cam.x = 0;
	effects.hideOverlays();
	effects.setChargeFill(-1, 0, false);
	effects.setChargeFill(1, 0, false);
	effects.updateHud(state);
}

/**
 * @param {State} state
 * @returns {Runner}
 */
export function player(state) {
	return /** @type {Runner} */ (state.runners[0]);
}

/**
 * Can this runner start charging a jump?
 *
 * @param {State} state
 * @param {Runner} r
 */
export function canJump(state, r) {
	return state.mode === 'race' && r.grounded && r.hurtMs <= 0 && !r.charge;
}

/**
 * @param {State} state
 * @param {Runner} r
 * @param {number} dir
 */
export function startCharge(state, r, dir) {
	if (!canJump(state, r)) return false;
	r.charge = { dir, c: 0, cancel: false, target: NaN, aim: false };
	r.facing = dir;
	return true;
}

/**
 * Release the charge: jump unless cancelled.
 *
 * @param {State} state
 * @param {Runner} r
 * @param {Effects} effects
 */
export function endCharge(state, r, effects) {
	const c = r.charge;
	if (!c) return;
	r.charge = null;
	if (r.id === 0) effects.setChargeFill(c.dir, 0, false);
	if (!c.cancel) doJump(state, r, effects, c.c, c.dir);
}

/**
 * @param {State} state
 * @param {Runner} r
 * @param {Effects} effects
 * @param {number} c Charge 0..1.
 * @param {number} dir
 */
export function doJump(state, r, effects, c, dir) {
	if (state.mode !== 'race' || !r.grounded || r.hurtMs > 0) return;
	const v = jumpVelocity(c, dir);
	r.vx = v.vx;
	r.vy = v.vy;
	r.grounded = false;
	r.facing = dir;
	if (r.id === 0) {
		effects.play('jump');
		effects.hideHint();
	}
	puff(state, r.x, GROUND_Y, '#d9c7a3', 5);
}

/**
 * The player's "action": take if the holder is close, else grab a dropped
 * carrot in reach, else search the nearest bush in reach.
 *
 * @param {State} state
 * @param {Effects} effects
 * @returns {boolean} Whether anything happened.
 */
export function playerAction(state, effects) {
	if (state.mode !== 'race') return false;
	const me = player(state);
	if (canTake(state, 0)) return doTake(state, effects, 0);
	if (state.carrot.at === 'ground' && Math.abs(state.carrot.x - me.x) <= REACH) {
		return doPickUp(state, effects, 0);
	}
	let best = -1;
	let bestD = Infinity;
	state.course.spots.forEach((x, i) => {
		const d = Math.abs(x - me.x);
		if (d <= REACH && d < bestD) {
			best = i;
			bestD = d;
		}
	});
	if (best >= 0) {
		doSearch(state, effects, 0, best);
		return true;
	}
	return false;
}

/**
 * @param {State} state
 * @param {Effects} effects
 * @param {number} id
 * @param {number} spot
 */
export function doSearch(state, effects, id, spot) {
	if (state.mode !== 'race') return 'far';
	const res = searchSpot(state, id, spot);
	const x = state.course.spots[spot] ?? 0;
	if (res === 'found') {
		sparkle(state, x, GROUND_Y - 40);
		effects.play('carrot');
		effects.toast(
			id === 0 ? 'You found the golden carrot! 🥕' : 'Rival found the golden carrot!',
		);
	} else if (res === 'empty') {
		puff(state, x, GROUND_Y - 30, '#7cc46a', 8);
		if (id === 0) {
			effects.play('rustle');
			effects.toast('Nothing in this bush…', 1200);
		}
	} else if (res === 'far' && id === 0) {
		effects.toast('Hop closer to search!', 1200);
	}
	effects.updateHud(state);
	return res;
}

/**
 * @param {State} state
 * @param {Effects} effects
 * @param {number} id
 */
export function doPickUp(state, effects, id) {
	if (state.mode !== 'race' || !pickUp(state, id)) return false;
	const r = /** @type {Runner} */ (state.runners[id]);
	sparkle(state, r.x, r.y - 40);
	effects.play('carrot');
	if (id === 0) effects.toast('Got the golden carrot back! 🥕');
	effects.updateHud(state);
	return true;
}

/**
 * @param {State} state
 * @param {Effects} effects
 * @param {number} id
 */
export function doTake(state, effects, id) {
	if (state.mode !== 'race' || !take(state, id)) return false;
	const r = /** @type {Runner} */ (state.runners[id]);
	sparkle(state, r.x, r.y - 40);
	effects.play('take');
	effects.toast(id === 0 ? 'You took the golden carrot! 🥕' : 'Rival took the golden carrot!');
	effects.updateHud(state);
	return true;
}

/**
 * Bonk: freeze, drop the carrot in front of the obstacle, and queue the
 * snap-back one obstacle earlier.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {Runner} r
 * @param {number} k Obstacle index.
 */
export function bonk(state, effects, r, k) {
	const ob = state.course.obstacles[k];
	if (!ob) return;
	r.hurtMs = HURT_MS;
	r.hurtKind = ob.kind;
	r.hurtOb = k;
	r.charge = null;
	r.vx = 0;
	r.vy = 0;
	if (state.carrot.at === 'held' && state.carrot.holder === r.id) {
		drop(state, dropX(state.course, k));
		if (r.id === 0) effects.toast('Oops! You dropped the golden carrot!');
	}
	const color = ob.kind === 'water' ? '#6ec3f0' : ob.kind === 'fire' ? '#ff9a3c' : '#ffffff';
	puff(state, r.x, r.y - 18, color, 14);
	if (r.id === 0) {
		effects.play(ob.kind === 'water' ? 'splash' : 'ouch');
		effects.setChargeFill(-1, 0, false);
		effects.setChargeFill(1, 0, false);
	}
	effects.updateHud(state);
}

/**
 * @param {State} state
 * @param {Runner} r
 */
function respawn(state, r) {
	r.x = respawnX(state.course, r.hurtOb);
	r.y = GROUND_Y;
	r.vx = 0;
	r.vy = 0;
	r.grounded = true;
	r.facing = 1;
	r.invulnMs = INVULN_MS;
	r.hurtOb = -1;
	puff(state, r.x, r.y - 18, '#ffffff', 10);
}

/**
 * Real-time update: countdown, then fixed physics steps.
 *
 * @param {State} state
 * @param {number} dt Frame ms.
 * @param {Effects} effects
 */
export function update(state, dt, effects) {
	state.clock += dt;
	updateParticles(state, dt);
	for (const s of state.spots) s.rustleMs = Math.max(0, s.rustleMs - dt);

	if (state.mode === 'countdown') {
		const before = Math.ceil(state.countdownMs / 1000);
		state.countdownMs -= dt;
		const after = Math.ceil(state.countdownMs / 1000);
		if (after !== before && after > 0) effects.play('tick');
		if (state.countdownMs <= 0) {
			state.mode = 'race';
			effects.play('go');
			effects.showHint();
		}
		effects.setCountdown(state.countdownMs > 0 ? String(after) : 'Go!');
	}
	if (state.mode === 'race') {
		let acc = (accum.get(state) ?? 0) + dt;
		while (acc >= STEP_MS && state.mode === 'race') {
			fixedStep(state, effects);
			acc -= STEP_MS;
		}
		accum.set(state, acc);
		effects.updateTimer(state);
		effects.setTake(canTake(state, 0));
	}
	follow(state);
}

/**
 * One fixed simulation step for every runner.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function fixedStep(state, effects) {
	state.t += STEP_MS;
	const carrot = state.carrot;
	carrot.guard = Math.max(0, carrot.guard - STEP_MS);

	for (const r of state.runners) {
		r.invulnMs = Math.max(0, r.invulnMs - STEP_MS);
		r.landMs = Math.max(0, r.landMs - STEP_MS);
		if (r.hurtMs > 0) {
			r.hurtMs -= STEP_MS;
			// Sink into a pit while the bonk plays out.
			if (r.hurtKind === 'water' || r.hurtKind === 'fire') r.y += 0.6;
			if (r.hurtMs <= 0) respawn(state, r);
			continue;
		}
		if (r.ai) runIntent(state, effects, r);
		if (r.charge) {
			if (!r.charge.aim) r.charge.c = Math.min(1, r.charge.c + STEP_MS / CHARGE_TIME);
			if (r.id === 0) effects.setChargeFill(r.charge.dir, r.charge.c, r.charge.cancel);
			if (!Number.isNaN(r.charge.target) && r.charge.c >= r.charge.target) {
				const c = r.charge;
				r.charge = null;
				doJump(state, r, effects, c.target, c.dir);
			}
		}
		const wasGrounded = r.grounded;
		const ev = step(state.course, r, state.t, r.invulnMs <= 0);
		if (ev === 'hit') {
			const k = hitTest(state.course, r.x, r.y, state.t, r.invulnMs <= 0);
			if (k >= 0) {
				bonk(state, effects, r, k);
				continue;
			}
		}
		if (!wasGrounded && r.grounded) {
			r.landMs = 140;
			puff(state, r.x, GROUND_Y, '#d9c7a3', 4);
			if (r.id === 0) effects.play('land');
		}
		if (carrot.at === 'held' && carrot.holder === r.id) {
			carrot.x = r.x;
			if (r.x >= state.course.finishX) {
				finish(state, effects, r);
				return;
			}
		} else if (r.id === 0 && r.x >= state.course.finishX && !state.warnedFinish) {
			state.warnedFinish = true;
			effects.toast('You need the golden carrot to finish! 🥕');
		}
	}
}

/**
 * @param {State} state
 * @param {Effects} effects
 * @param {Runner} r
 */
function runIntent(state, effects, r) {
	const intent = think(state, r, STEP_MS);
	if (!intent) return;
	switch (intent.type) {
		case 'hop':
			if (startCharge(state, r, intent.dir) && r.charge) r.charge.target = intent.c;
			break;
		case 'search':
			doSearch(state, effects, r.id, intent.spot);
			break;
		case 'pickup':
			doPickUp(state, effects, r.id);
			break;
		case 'take':
			doTake(state, effects, r.id);
			break;
	}
}

/**
 * @param {State} state
 * @param {Effects} effects
 * @param {Runner} r
 */
function finish(state, effects, r) {
	state.mode = 'done';
	let best = false;
	if (state.raceMode === 'solo') {
		if (state.bestSolo === null || state.t < state.bestSolo) {
			state.bestSolo = state.t;
			best = true;
			effects.saveBest(state.t);
		}
	}
	state.result = { winner: r.id, time: state.t, best };
	for (const x of state.runners) x.charge = null;
	effects.setChargeFill(-1, 0, false);
	effects.setChargeFill(1, 0, false);
	effects.setTake(false);
	effects.play(r.id === 0 ? 'win' : 'lose');
	for (let i = 0; i < 4; i++) sparkle(state, r.x + (i - 1.5) * 30, GROUND_Y - 60);
	effects.updateHud(state);
	effects.showEndCard(state);
}

/**
 * Camera follows the player, leading a little in the direction of travel.
 *
 * @param {State} state
 */
export function follow(state) {
	const me = state.runners[0];
	if (!me) return;
	const target = me.x - state.view.w * 0.36;
	state.cam.x += (target - state.cam.x) * 0.12;
	state.cam.x = clampCamX(state, state.cam.x);
	// Extra height from a tall screen shows more sky, not more dirt.
	state.cam.y = 600 - state.view.h;
}

/**
 * @param {State} state
 * @param {number} x
 */
export function clampCamX(state, x) {
	return Math.max(0, Math.min(state.course.length - state.view.w, x));
}

/**
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @param {string} color
 * @param {number} n
 */
export function puff(state, x, y, color, n) {
	for (let i = 0; i < n; i++) {
		const a = state.rng() * Math.PI * 2;
		const s = 30 + state.rng() * 90;
		state.particles.push({
			x,
			y,
			vx: Math.cos(a) * s,
			vy: Math.sin(a) * s - 40,
			life: 420,
			max: 420,
			r: 3 + state.rng() * 4,
			color,
			g: 0.3,
		});
	}
}

/**
 * @param {State} state
 * @param {number} x
 * @param {number} y
 */
function sparkle(state, x, y) {
	for (let i = 0; i < 16; i++) {
		const a = (i / 16) * Math.PI * 2;
		state.particles.push({
			x,
			y,
			vx: Math.cos(a) * 140,
			vy: Math.sin(a) * 140,
			life: 650,
			max: 650,
			r: 3,
			color: i % 2 ? '#ffd84a' : '#fff6c2',
			g: 0,
		});
	}
}

/**
 * @param {State} state
 * @param {number} dt
 */
function updateParticles(state, dt) {
	const s = dt / 1000;
	for (const p of state.particles) {
		p.life -= dt;
		p.vy += 900 * p.g * s;
		p.x += p.vx * s;
		p.y += p.vy * s;
	}
	state.particles = state.particles.filter((p) => p.life > 0);
}
