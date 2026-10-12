/**
 * Game rules and the fixed-step update. The local player's verbs (charge,
 * jump, search, grab, take) live here; anything that changes the carrot goes
 * through `claim`, which solo play applies directly and online play hands to
 * the session (`state.link`) to be ordered by the relay. Remote runners are
 * moved by multi.js from their owners' snapshots and skipped by the physics.
 */

import { applyClaim, canPickUp, canSearch, canTake, cloneContest, freshContest } from './carrot.js';
import {
	AUTO_GRAB,
	CHARGE_TIME,
	COUNTDOWN_MS,
	GROUND_Y,
	HURT_MS,
	INVULN_MS,
	START_X,
	STEP_MS,
} from './constants.js';
import { dropX, generateCourse, respawnAt } from './course.js';
import { hitTest, jumpVelocity, step } from './physics.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Runner} Runner */
/** @typedef {import('./bunny.js').Look} Look */
/** @typedef {import('./carrot.js').Claim} Claim */
/** @typedef {import('./carrot.js').Contest} Contest */
/** @typedef {import('./ui.js').Effects} Effects */

/**
 * Fixed-step accumulator. Kept outside `State` on purpose — it's loop
 * plumbing, not game state — but per-state so tests can run several states.
 *
 * @type {WeakMap<State, number>}
 */
const accum = new WeakMap();

/** Online, at most this many catch-up steps per frame before skipping ahead. */
const MAX_CATCHUP_STEPS = 120;

/**
 * @param {number} id
 * @param {string} name
 * @param {Look} look
 * @param {number} x
 * @param {boolean} [remote]
 * @returns {Runner}
 */
export function makeRunner(id, name, look, x, remote = false) {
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
		remote,
		stale: false,
	};
}

/**
 * Build a fresh race on `seed` and start the countdown. Leaves just the local
 * player on the track; an online session adds the others.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {number} seed
 */
export function startRace(state, effects, seed) {
	state.seed = seed;
	state.course = generateCourse(seed);
	state.t = 0;
	state.countdownMs = COUNTDOWN_MS;
	state.mode = 'countdown';
	state.result = null;
	state.warnedFinish = false;
	state.claimedFinish = false;
	state.particles = [];
	state.contest = freshContest(state.course.spots.length);
	state.rustle = state.course.spots.map(() => 0);
	state.runners = [makeRunner(0, 'You', state.look, START_X)];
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
	return state.mode === 'race' && !r.remote && r.grounded && r.hurtMs <= 0 && !r.charge;
}

/**
 * @param {State} state
 * @param {Runner} r
 * @param {number} dir
 */
export function startCharge(state, r, dir) {
	if (!canJump(state, r)) return false;
	r.charge = { dir, c: 0, cancel: false, aim: false };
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
	if (state.mode !== 'race' || r.remote || !r.grounded || r.hurtMs > 0) return;
	const v = jumpVelocity(c, dir);
	r.vx = v.vx;
	r.vy = v.vy;
	r.grounded = false;
	r.facing = dir;
	if (r.id === 0) {
		effects.play('jump');
		effects.hideHint();
	}
	puff(state, r.x, r.y, '#d9c7a3', 5);
}

/**
 * Make a carrot claim for the local player. Solo play applies it on the spot;
 * online, the session applies it optimistically and the relay's order has the
 * final say (see carrot.js).
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {Claim} c
 */
export function claim(state, effects, c) {
	if (state.link) {
		state.link.claim(c);
		return;
	}
	const prev = cloneContest(state.contest);
	applyClaim(state.contest, state.course.carrotSpot, c, 0, state.t);
	contestChanged(state, effects, prev);
	if (state.contest.winner >= 0 && state.mode === 'race')
		finish(state, effects, state.contest.winner);
}

/**
 * React to the carrot changing hands — locally predicted or confirmed by the
 * relay, by us or by anyone else: toasts, sounds and sparkles.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {Contest} prev
 * @param {boolean} [beaten] Our own grab just lost a race (online rollback), so
 *   "they took yours" would be wrong — they simply got there first.
 */
export function contestChanged(state, effects, prev, beaten = false) {
	const cur = state.contest;
	cur.searched.forEach((done, i) => {
		if (done && !prev.searched[i]) {
			state.rustle[i] = 450;
			const s = state.course.spots[i];
			if (s && s.kind !== 'open') puff(state, s.x, s.y - 30, '#7cc46a', 8);
		}
	});
	const a = prev.carrot;
	const b = cur.carrot;
	if (a.at !== b.at || a.holder !== b.holder) {
		const who = runnerName(state, b.holder);
		const was = runnerName(state, a.holder);
		if (b.at === 'held') {
			const r = state.runners[b.holder];
			if (r) sparkle(state, r.x, r.y - 40);
			if (beaten && a.holder === 0) {
				effects.toast(`${who} got there first!`);
			} else if (a.at === 'held') {
				effects.play('take');
				effects.toast(
					b.holder === 0
						? 'You took the golden carrot! 🥕'
						: a.holder === 0
							? `${who} took your golden carrot!`
							: `${who} took the golden carrot!`,
				);
			} else {
				effects.play('carrot');
				const verb = a.at === 'hidden' ? 'found' : 'grabbed';
				effects.toast(
					b.holder === 0
						? `You ${verb} the golden carrot! 🥕`
						: `${who} ${verb} the golden carrot!`,
				);
			}
		} else if (b.at === 'ground' && a.at === 'held') {
			effects.toast(
				a.holder === 0
					? 'Oops! You dropped the golden carrot!'
					: `${was} dropped the golden carrot!`,
			);
		}
		if (b.holder !== 0) state.claimedFinish = false;
	}
	effects.updateHud(state);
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
	if (canTake(state, 0)) return doTake(state, effects);
	if (canPickUp(state, 0)) return doPickUp(state, effects);
	let best = -1;
	let bestD = Infinity;
	state.course.spots.forEach((s, i) => {
		const d = Math.abs(s.x - me.x);
		if (canSearch(state, 0, i) && d < bestD) {
			best = i;
			bestD = d;
		}
	});
	if (best >= 0) {
		doSearch(state, effects, best);
		return true;
	}
	return false;
}

/**
 * Search bush `spot` as the local player.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {number} spot
 * @returns {'found' | 'empty' | 'far' | 'searched'}
 */
export function doSearch(state, effects, spot) {
	if (state.mode !== 'race') return 'far';
	const kind = state.course.spots[spot]?.kind;
	if (!canSearch(state, 0, spot)) {
		effects.toast(kind === 'open' ? 'Hop up there to grab it!' : 'Hop closer to search!', 1200);
		return 'far';
	}
	state.rustle[spot] = 450;
	if (state.contest.searched[spot]) return 'searched';
	claim(state, effects, { type: 'search', spot });
	const c = state.contest.carrot;
	if (c.at === 'held' && c.holder === 0 && spot === state.course.carrotSpot) return 'found';
	effects.play('rustle');
	effects.toast(kind === 'tree' ? 'Nothing up this tree…' : 'Nothing in this bush…', 1200);
	return 'empty';
}

/**
 * Pick the dropped carrot up as the local player.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function doPickUp(state, effects) {
	if (state.mode !== 'race' || !canPickUp(state, 0)) return false;
	claim(state, effects, { type: 'pickup' });
	return true;
}

/**
 * Take the carrot off whoever has it, as the local player.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function doTake(state, effects) {
	if (state.mode !== 'race' || !canTake(state, 0)) return false;
	claim(state, effects, { type: 'take', from: state.contest.carrot.holder });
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
	const c = state.contest.carrot;
	if (r.id === 0 && c.at === 'held' && c.holder === 0) {
		claim(state, effects, { type: 'drop', x: dropX(state.course, k) });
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
	const at = respawnAt(state.course, r.hurtOb);
	r.x = at.x;
	r.y = at.y;
	r.vx = 0;
	r.vy = 0;
	r.grounded = true;
	r.facing = 1;
	r.invulnMs = INVULN_MS;
	r.hurtOb = -1;
	puff(state, r.x, r.y - 18, '#ffffff', 10);
}

/**
 * Real-time update: countdown, then fixed physics steps. Solo play runs its
 * own clock; online, the race clock is the relay's (`link.raceTime()`), so
 * smashers and flames line up on every screen.
 *
 * @param {State} state
 * @param {number} dt Frame ms.
 * @param {Effects} effects
 */
export function update(state, dt, effects) {
	state.clock += dt;
	updateParticles(state, dt);
	state.rustle = state.rustle.map((ms) => Math.max(0, ms - dt));
	const link = state.link;
	link?.frame(dt);

	if (state.mode === 'countdown') {
		const before = Math.ceil(state.countdownMs / 1000);
		state.countdownMs = link ? -link.raceTime() : state.countdownMs - dt;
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
		if (link) {
			const target = link.raceTime();
			if (target - state.t > MAX_CATCHUP_STEPS * STEP_MS) {
				state.t = target - MAX_CATCHUP_STEPS * STEP_MS;
			}
			while (state.t + STEP_MS <= target && state.mode === 'race') fixedStep(state, effects);
		} else {
			let acc = (accum.get(state) ?? 0) + dt;
			while (acc >= STEP_MS && state.mode === 'race') {
				fixedStep(state, effects);
				acc -= STEP_MS;
			}
			accum.set(state, acc);
		}
		effects.updateTimer(state);
		effects.setTake(canTake(state, 0));
	}
	follow(state);
}

/**
 * One fixed simulation step for every locally simulated runner.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function fixedStep(state, effects) {
	state.t += STEP_MS;
	for (const r of state.runners) {
		if (r.remote) continue;
		r.invulnMs = Math.max(0, r.invulnMs - STEP_MS);
		r.landMs = Math.max(0, r.landMs - STEP_MS);
		if (r.hurtMs > 0) {
			r.hurtMs -= STEP_MS;
			// Sink into a pit while the bonk plays out.
			if (r.hurtKind === 'water' || r.hurtKind === 'fire') r.y += 0.6;
			if (r.hurtMs <= 0) respawn(state, r);
			continue;
		}
		if (r.charge) {
			if (!r.charge.aim) r.charge.c = Math.min(1, r.charge.c + STEP_MS / CHARGE_TIME);
			if (r.id === 0) effects.setChargeFill(r.charge.dir, r.charge.c, r.charge.cancel);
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
		const carrot = state.contest.carrot;
		if (!wasGrounded && r.grounded) {
			r.landMs = 140;
			puff(state, r.x, r.y, '#d9c7a3', 4);
			if (r.id === 0) effects.play('land');
			// Landing right on a dropped carrot — or one lying out in the open —
			// scoops it up.
			if (r.id === 0 && carrot.at === 'ground' && Math.abs(r.x - carrot.x) <= AUTO_GRAB) {
				doPickUp(state, effects);
			}
			const open = state.course.spots[state.course.carrotSpot];
			if (
				r.id === 0 &&
				carrot.at === 'hidden' &&
				open?.kind === 'open' &&
				Math.abs(r.x - open.x) <= AUTO_GRAB * 2 &&
				Math.abs(r.y - open.y) < 4
			) {
				doSearch(state, effects, state.course.carrotSpot);
			}
		}
		if (r.id !== 0 || state.mode !== 'race') continue;
		if (carrot.at === 'held' && carrot.holder === 0) {
			if (r.x >= state.course.finishX && !state.claimedFinish) {
				state.claimedFinish = true;
				claim(state, effects, { type: 'finish' });
			}
		} else if (r.x >= state.course.finishX && !state.warnedFinish) {
			state.warnedFinish = true;
			effects.toast('You need the golden carrot to finish! 🥕');
		}
	}
}

/**
 * @param {State} state
 * @param {number} id
 */
function runnerName(state, id) {
	return state.runners[id]?.name ?? 'Someone';
}

/**
 * The race is over: `winner` crossed the line with the carrot.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {number} winner Runner id.
 */
export function finish(state, effects, winner) {
	if (state.mode === 'done') return;
	state.mode = 'done';
	let best = false;
	if (!state.link && winner === 0 && (state.bestSolo === null || state.t < state.bestSolo)) {
		state.bestSolo = state.t;
		best = true;
		effects.saveBest(state.t);
	}
	state.result = { winner, time: state.t, best };
	for (const x of state.runners) x.charge = null;
	effects.setChargeFill(-1, 0, false);
	effects.setChargeFill(1, 0, false);
	effects.setTake(false);
	effects.play(winner === 0 ? 'win' : 'ouch');
	const r = state.runners[winner];
	if (r) for (let i = 0; i < 4; i++) sparkle(state, r.x + (i - 1.5) * 30, r.y - 60);
	effects.updateHud(state);
	effects.showEndCard(state, state.link?.endInfo());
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
	// Extra height from a tall screen shows more sky, not more dirt; climb
	// with a bunny that's high up on a hill, platform or treetop.
	const lowest = 600 - state.view.h;
	const want = Math.min(lowest, me.y - state.view.h * 0.62);
	state.cam.y += (want - state.cam.y) * 0.1;
	state.cam.y = Math.min(lowest, state.cam.y);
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
