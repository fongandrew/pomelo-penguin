/**
 * The rolling-sphere sim. One `stepPanda` per tick handles roll/glide/walk,
 * the speed-vs-control steering curve, charged jumps, ramp lips, landings
 * (tuck-and-slam), bounce pads, obstacles and course walls. Pure state-in,
 * state-out — no DOM, no renderer — so the whole sim runs under vitest.
 */

import { PHYS } from './constants.js';
import { heightAt, normalAt, surfaceAt } from './terrain.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./surfaces.js').Surface} Surface */

/**
 * Steering turn rate falls off with speed (spec §2, the core tension):
 * `base * clamp(1 - speed/maxSteerSpeed, min, 1)`. Sharp at a crawl, wide at
 * full tilt.
 *
 * @param {number} speed
 * @returns {number} rad/s
 */
export function turnRate(speed) {
	const t = Math.min(1, Math.max(PHYS.steerMinTurnRate, 1 - speed / PHYS.maxSteerSpeed));
	return PHYS.steerBaseTurnRate * t;
}

/**
 * Advance the panda by `dt` seconds.
 *
 * @param {State} state
 * @param {number} dt
 */
export function stepPanda(state, dt) {
	const p = state.panda;
	const c = state.course;
	const surf = surfaceAt(c, p.x, p.z);
	p.surface = surf.id;

	if (p.grounded) {
		p.form = p.tucked ? 'roll' : 'walk';
		if (p.form === 'roll') {
			groundRoll(state, surf, dt);
		} else {
			walk(state, dt);
		}
		chargeOrJump(state, dt);
	} else {
		p.form = p.tucked ? 'roll' : 'glide';
		state.airTime += dt;
		airStep(state, dt);
	}

	// Integrate horizontally; soft valley walls plus a hard clamp.
	p.x += p.vx * dt;
	p.z += p.vz * dt;
	const lim = c.width / 2 - PHYS.wallMargin - PHYS.pandaRadius;
	if (p.x > lim) {
		p.x = lim;
		if (p.vx > 0) p.vx = -p.vx * PHYS.wallRestitution;
	} else if (p.x < -lim) {
		p.x = -lim;
		if (p.vx < 0) p.vx = -p.vx * PHYS.wallRestitution;
	}
	if (p.z < 1) {
		p.z = 1;
		if (p.vz < 0) p.vz = 0;
	}
	if (p.z > c.length - 2) p.z = c.length - 2;

	// Vertical resolve: follow the ground, leave it at lips/crests, land.
	const groundY = heightAt(c, p.x, p.z) + PHYS.pandaRadius;
	if (p.grounded) {
		const prevY = p.y;
		const ballisticY = p.y + (p.vy - 0.5 * PHYS.gravity * dt) * dt;
		if (ballisticY > groundY + 0.02) {
			// Ground fell away faster than gravity — ramp lip, crest, cliff.
			p.grounded = false;
			p.y = ballisticY;
			p.vy -= PHYS.gravity * dt;
		} else {
			p.y = groundY;
			// Terrain-following vertical speed, clamped to what the horizontal
			// speed could plausibly produce — a large snap (settling after a
			// teleport, pit walls) must not read as a catapult.
			const follow = dt > 0 ? (groundY - prevY) / dt : 0;
			const maxFollow = Math.hypot(p.vx, p.vz) * 1.2 + 2;
			p.vy = Math.max(-maxFollow, Math.min(maxFollow, follow));
		}
	} else {
		p.y += p.vy * dt;
		if (p.y <= groundY) land(state, groundY);
	}

	if (p.grounded) checkPads(state);
	collideObstacles(state);
}

/**
 * Grounded + tucked: gravity along the slope, speed-scaled steering, surface
 * friction/boost/speed-cap, the stall auto-assist, and roll spin.
 *
 * @param {State} state
 * @param {Surface} surf
 * @param {number} dt
 */
function groundRoll(state, surf, dt) {
	const p = state.panda;
	const n = normalAt(state.course, p.x, p.z);
	const g = PHYS.gravity;

	// Gravity projected onto the surface plane (horizontal components).
	p.vx += g * n.y * n.x * dt;
	p.vz += g * n.y * n.z * dt;

	// Steering: rotate the velocity vector (speed is preserved; commitment to
	// a fast line costs precision, not momentum). Grip scales the rate.
	// Sign convention: steer +1 = player's right. The camera chases along +z,
	// which puts world -x on the right of the screen — hence the negation.
	const steer = -state.input.steer;
	if (steer !== 0) {
		const speed = Math.hypot(p.vx, p.vz);
		if (speed > 1.2) {
			const theta = steer * turnRate(speed) * surf.gripMultiplier * dt;
			const cos = Math.cos(theta);
			const sin = Math.sin(theta);
			const vx = p.vx * cos + p.vz * sin;
			p.vz = -p.vx * sin + p.vz * cos;
			p.vx = vx;
		} else {
			p.vx += steer * PHYS.steerLowSpeedAccel * surf.gripMultiplier * dt;
		}
	}

	// Rolling resistance, scaled by the surface.
	const damp = Math.max(0, 1 - PHYS.rollDrag * surf.frictionMultiplier * dt);
	p.vx *= damp;
	p.vz *= damp;

	// Designer boost lanes push along the current direction of travel.
	if (surf.boostAccel > 0) {
		const s = Math.hypot(p.vx, p.vz);
		const ux = s > 0.5 ? p.vx / s : 0;
		const uz = s > 0.5 ? p.vz / s : 1;
		p.vx += surf.boostAccel * ux * dt;
		p.vz += surf.boostAccel * uz * dt;
	}

	// Soft speed cap: excess over the surface cap decays quickly.
	const cap = PHYS.maxSpeed * surf.maxSpeedMultiplier;
	const s = Math.hypot(p.vx, p.vz);
	if (s > cap) {
		const eased = cap + (s - cap) * Math.max(0, 1 - PHYS.softCapDrag * dt);
		p.vx *= eased / s;
		p.vz *= eased / s;
	}

	// Forward auto-assist: nudge out of near-stalls on shallow ground so a
	// minor dip never dumps the player into walk-recovery (spec §2).
	const slopeMag = Math.hypot(n.x, n.z);
	if (s < PHYS.stallSpeed && slopeMag < PHYS.stallSlope && !state.input.jumpHeld) {
		p.vz += PHYS.stallAssist * dt;
	}

	p.spin += (Math.hypot(p.vx, p.vz) / PHYS.pandaRadius) * dt;
}

/**
 * Grounded + untucked: the deliberately low-utility recovery waddle. Ignores
 * slope (it can climb out of ditches) and converges on a slow steered walk.
 *
 * @param {State} state
 * @param {number} dt
 */
function walk(state, dt) {
	const p = state.panda;
	const k = Math.min(1, PHYS.walkSettle * dt);
	p.vx += (-state.input.steer * PHYS.walkSteer - p.vx) * k;
	p.vz += (PHYS.walkSpeed - p.vz) * k;
}

/**
 * Hold-to-charge, release-to-launch (spec §2). Walk gets a fixed recovery hop.
 *
 * @param {State} state
 * @param {number} dt
 */
function chargeOrJump(state, dt) {
	const p = state.panda;
	if (state.input.jumpHeld) {
		p.charge = p.charge < 0 ? 0 : Math.min(1, p.charge + dt / PHYS.jumpChargeTime);
		// Compressing against the ground drags a little.
		const damp = Math.max(0, 1 - PHYS.chargeDrag * dt);
		p.vx *= damp;
		p.vz *= damp;
	} else if (p.charge >= 0) {
		const n = normalAt(state.course, p.x, p.z);
		const power =
			p.form === 'walk'
				? PHYS.walkHop
				: PHYS.jumpMin + (PHYS.jumpMax - PHYS.jumpMin) * p.charge;
		p.vx += n.x * power;
		p.vy = Math.max(p.vy, 0) + n.y * power;
		p.vz += n.z * power;
		p.grounded = false;
		state.events.push({ type: 'jump', charge: p.charge });
		p.charge = -1;
	}
}

/**
 * Airborne: tucked falls fast (with token steering), untucked glides —
 * reduced fall, strong lateral authority, bleeding forward speed.
 *
 * @param {State} state
 * @param {number} dt
 */
function airStep(state, dt) {
	const p = state.panda;
	if (p.form === 'glide') {
		p.vy -= PHYS.gravity * PHYS.glideGravityFactor * dt;
		if (p.vy < -PHYS.glideFallCap) p.vy = -PHYS.glideFallCap;
		p.vx += -state.input.steer * PHYS.glideSteerAuthority * dt;
		p.vz *= Math.max(0, 1 - PHYS.glideForwardDrag * dt);
	} else {
		p.vy -= PHYS.gravity * dt;
		p.vx += -state.input.steer * PHYS.airSteerTuck * dt;
		p.spin += (Math.hypot(p.vx, p.vz) / PHYS.pandaRadius) * dt;
	}
	// Releasing a held charge mid-air just discards it.
	if (!state.input.jumpHeld) p.charge = -1;
}

/**
 * Touch down. Tucked landings are inelastic and convert impact into roll
 * speed (the tuck-and-slam payoff, spec §2/§9); untucked landings plop into
 * a walk.
 *
 * @param {State} state
 * @param {number} groundY
 */
function land(state, groundY) {
	const p = state.panda;
	const n = normalAt(state.course, p.x, p.z);
	const vn = p.vx * n.x + p.vy * n.y + p.vz * n.z;
	const impact = Math.max(0, -vn);
	p.y = groundY;
	p.grounded = true;
	if (p.tucked) {
		// Remove the into-ground component…
		p.vx -= vn * n.x;
		p.vy -= vn * n.y;
		p.vz -= vn * n.z;
		let slam = false;
		if (impact > PHYS.slamMinImpact) {
			// …and pay part of it back as roll speed along the travel direction.
			const sp = Math.hypot(p.vx, p.vz);
			const ux = sp > 0.5 ? p.vx / sp : 0;
			const uz = sp > 0.5 ? p.vz / sp : 1;
			const gain = impact * PHYS.slamConvert;
			p.vx += ux * gain;
			p.vz += uz * gain;
			slam = true;
		}
		state.events.push({ type: 'land', impact, slam });
	} else {
		p.vx *= PHYS.walkLandDamp;
		p.vz *= PHYS.walkLandDamp;
		p.vy = 0;
		state.events.push({ type: 'land', impact, slam: false });
	}
}

/**
 * Bounce pads launch regardless of charge (spec §2).
 *
 * @param {State} state
 */
function checkPads(state) {
	const p = state.panda;
	for (const pad of state.course.pads) {
		const dz = pad.z - p.z;
		if (dz < -6 || dz > 6) continue;
		if (Math.hypot(p.x - pad.x, dz) <= pad.r + PHYS.pandaRadius * 0.5) {
			p.vy = pad.strength;
			p.grounded = false;
			p.charge = -1;
			state.events.push({ type: 'bounce' });
			return;
		}
	}
}

/**
 * Obstacles scrub speed and push the panda out — never a kill (spec §5).
 * Logs are capsules along x; everything else is a vertical cylinder. A high
 * enough jump clears them.
 *
 * @param {State} state
 */
function collideObstacles(state) {
	const p = state.panda;
	const c = state.course;
	for (const o of c.obstacles) {
		if (o.z - p.z < -8 || o.z - p.z > 8) continue;
		// Nearest point on the obstacle's footprint (segment for logs).
		const half = (o.len ?? 0) / 2;
		const cx = Math.min(o.x + half, Math.max(o.x - half, p.x));
		const dx = p.x - cx;
		const dz = p.z - o.z;
		const d = Math.hypot(dx, dz);
		const minD = o.r + PHYS.pandaRadius;
		if (d >= minD || d === 0) continue;
		// Over the top? Compare ball bottom to obstacle top.
		if (p.y - PHYS.pandaRadius > heightAt(c, cx, o.z) + o.h - 0.1) continue;
		const nx = dx / d;
		const nz = dz / d;
		p.x = cx + nx * minD;
		p.z = o.z + nz * minD;
		const vn = p.vx * nx + p.vz * nz;
		if (vn < 0) {
			// Keep the tangential part (scrubbed), bounce back a touch.
			p.vx = (p.vx - vn * nx) * PHYS.obstacleScrub + nx * PHYS.obstacleBounce;
			p.vz = (p.vz - vn * nz) * PHYS.obstacleScrub + nz * PHYS.obstacleBounce;
			state.events.push({ type: 'hit' });
		}
	}
}
