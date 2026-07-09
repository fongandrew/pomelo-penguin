/**
 * Water and body physics on top of Matter: the local water surface (waves ride
 * a moving gaussian crest), distributed buoyancy with keel righting, the
 * hamster's ground grip / coyote timing (ice-aware), and the self-calibrating
 * gravity estimate the jump predictor uses.
 */

import {
	AIR_DAMP,
	BUOY_DAMP,
	BUOY_K,
	COYOTE_MS,
	ICE_SLIDE_KEEP,
	KEEL_MAX,
	RIGHT_DAMP,
	RIGHT_SPRING,
	SHELTER_RANGE,
	WATER_AIRDRAG,
	WATER_Y,
	WAVE_SIGMA,
	WIND_GROUND_MAX,
	WIND_GROUND_PUSH,
} from './constants.js';
import { matter } from './matter.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./matter.js').GameBody} GameBody */
/** @typedef {import('./levels.js').Level} Level */

/**
 * X of the travelling wave crest, or null when the level has no waves — or
 * while the sea is resting between sweeps. The crest sweeps west→east with a
 * lead-in margin so it enters cleanly, then the water stays calm for
 * `waves.rest` ms before the next sweep (so waves don't pile onto every wind
 * gust back to back).
 *
 * @param {Level} level
 * @param {number} timeMs
 * @returns {number | null}
 */
export function waveCrestX(level, timeMs) {
	const waves = level.waves;
	if (!waves) return null;
	const span = level.worldW + 1200;
	const travel = span / waves.speed;
	const tp = timeMs % (travel + waves.rest);
	if (tp > travel) return null;
	return tp * waves.speed - 600;
}

/**
 * Local water surface Y at world X. Flat WATER_Y unless a wave crest is
 * passing — the crest raises the surface (smaller Y) with a gaussian profile.
 *
 * @param {Level} level
 * @param {number} timeMs
 * @param {number} x
 * @returns {number}
 */
export function waterYAt(level, timeMs, x) {
	const crest = waveCrestX(level, timeMs);
	if (crest === null || !level.waves) return WATER_Y;
	const d = (x - crest) / WAVE_SIGMA;
	return WATER_Y - level.waves.height * Math.exp(-d * d);
}

/**
 * Distributed buoyancy: sample lift along each floating item, damp vertical
 * and rocking motion, and gently right near-flat rafts (never fling a propped
 * plank). A dragged body is exempt — it's glued to the pointer.
 *
 * @param {State} state
 */
export function applyBuoyancy(state) {
	const { Body, Composite, Vector } = matter();
	if (!state.engine) return;
	const { level, timeMs } = state;
	for (const body of Composite.allBodies(state.engine.world)) {
		const b = /** @type {GameBody} */ (body);
		if (!b.gItem) continue;
		if (state.drag && state.drag.b === b) {
			b.frictionAir = 0.012;
			continue;
		}
		const ang = b.angle;
		const pos = b.position;
		/** @type {number} */
		let n;
		let span, thick, totalW;
		if (b.gKind === 'barrel') {
			n = 1;
			span = 0;
			thick = /** @type {number} */ (b.gR) * 2;
			totalW = thick;
		} else {
			totalW = /** @type {number} */ (b.gW);
			thick = /** @type {number} */ (b.gH);
			n = Math.max(3, Math.round(totalW / 18));
			span = totalW * 0.47;
		}
		const perW = totalW / n;
		let sub = false;
		for (let i = 0; i < n; i++) {
			const lx = n === 1 ? 0 : -span + 2 * span * (i / (n - 1));
			const wp = Vector.add(pos, Vector.rotate({ x: lx, y: 0 }, ang));
			const surface = waterYAt(level, timeMs, wp.x);
			const depth = Math.max(0, Math.min(wp.y + thick / 2 - surface, thick));
			if (depth > 0) {
				sub = true;
				const hx = wp.x - pos.x;
				const vyPt = Math.max(-20, Math.min(20, b.velocity.y + b.angularVelocity * hx));
				const lift = perW * depth * BUOY_K;
				const damp = BUOY_DAMP * (b.mass / n) * vyPt;
				Body.applyForce(b, wp, { x: 0, y: -lift - damp });
			}
		}
		if (sub && b.gKind !== 'barrel') {
			const a = Math.atan2(Math.sin(b.angle), Math.cos(b.angle));
			const w = Math.max(-3, Math.min(3, b.angularVelocity));
			const spring = Math.abs(a) < KEEL_MAX ? -RIGHT_SPRING * a : 0;
			b.torque += b.inertia * (spring - RIGHT_DAMP * w);
		}
		b.frictionAir = sub ? WATER_AIRDRAG : 0.02;
	}
}

/**
 * Whether any body the hamster is standing on is icy (an ice item, or an
 * island/rock on an ice level).
 *
 * @param {Set<GameBody>} touching
 * @returns {boolean}
 */
export function onIce(touching) {
	for (const b of touching) if (b.gIce) return true;
	return false;
}

/**
 * Whether the hamster is on solid land (an island or a rock) rather than a
 * floating item. Wind and wave wash can't shove anyone off solid land.
 *
 * @param {Set<GameBody>} touching
 * @returns {boolean}
 */
export function onSolidGround(touching) {
	for (const b of touching) if (b.gIsland !== undefined || b.gRock) return true;
	return false;
}

/**
 * The horizontal velocity of whatever raft the hamster is riding — the
 * touched item moving fastest sideways. 0 on solid land (or nothing).
 *
 * @param {Set<GameBody>} touching
 * @returns {number}
 */
export function rideVx(touching) {
	let v = 0;
	for (const b of touching) {
		if (b.gItem && Math.abs(b.velocity.x) > Math.abs(v)) v = b.velocity.x;
	}
	return v;
}

/**
 * Ground handling per frame: refresh the coyote window while planted, and
 * apply grip. On normal ground the hamster plants instantly (no sliding off a
 * bobbing plank); on ice the horizontal velocity is kept almost entirely —
 * that skid IS the Arctic's difficulty.
 *
 * @param {State} state
 * @param {number} dt Frame ms.
 */
export function updateGround(state, dt) {
	const { Body } = matter();
	const ham = state.ham;
	if (!ham) return;
	if (state.touching.size > 0 && Math.abs(ham.velocity.y) < 1.6) state.coyote = COYOTE_MS;
	else state.coyote = Math.max(0, state.coyote - dt);
	if (state.touching.size > 0 && ham.velocity.y > -0.5) {
		// The plant is relative to whatever he's standing on: a raft drifting in
		// the current (or bobbing plank) carries the hamster with it.
		const base = rideVx(state.touching);
		if (state.windPushed && state.level.wind && !onSolidGround(state.touching)) {
			// An unsheltered gust on a raft overrides the plant: slide the
			// hamster along, building up to a capped skid so he visibly gets
			// blown off. Solid islands and rocks are always safe footing.
			const dir = state.level.wind.dir;
			const vx = Math.max(
				base - WIND_GROUND_MAX,
				Math.min(base + WIND_GROUND_MAX, ham.velocity.x + dir * WIND_GROUND_PUSH),
			);
			Body.setVelocity(ham, { x: vx, y: ham.velocity.y });
		} else if (onIce(state.touching)) {
			Body.setVelocity(ham, {
				x: base + (ham.velocity.x - base) * ICE_SLIDE_KEEP,
				y: ham.velocity.y,
			});
		} else {
			Body.setVelocity(ham, { x: base, y: ham.velocity.y });
		}
	}
}

/**
 * Self-calibrate the predictor's gravity from real airborne motion, so the
 * dotted jump arc matches the engine without hardcoding Matter internals.
 *
 * @param {State} state
 */
export function calibrateGravity(state) {
	const ham = state.ham;
	if (!ham) return;
	const airborne = state.coyote <= 0 && state.touching.size === 0 && ham.position.y < WATER_Y;
	if (airborne) {
		const meas = ham.velocity.y - state.prevVy * AIR_DAMP;
		if (meas > 0.02 && meas < 3) state.gEst += (meas - state.gEst) * 0.25;
	}
	state.prevVy = ham.velocity.y;
}

/**
 * Wind shelter: true when some tall body sits just upwind of the hamster —
 * higher than his head and reaching below his feet-ish — so the gust can't
 * reach him. Pure: takes plain bounds-bearing bodies so tests can stub them.
 *
 * @param {Pick<GameBody, 'bounds'>[]} bodies Candidate blockers (items + rocks).
 * @param {{ x: number, y: number }} hamPos
 * @param {1 | -1} dir Wind direction (+1 blows east).
 * @returns {boolean}
 */
export function sheltered(bodies, hamPos, dir) {
	for (const b of bodies) {
		const cx = (b.bounds.min.x + b.bounds.max.x) / 2;
		const upwind = dir > 0 ? hamPos.x - cx : cx - hamPos.x;
		if (upwind <= 0 || upwind > SHELTER_RANGE) continue;
		if (b.bounds.min.y < hamPos.y - 14 && b.bounds.max.y > hamPos.y) return true;
	}
	return false;
}
