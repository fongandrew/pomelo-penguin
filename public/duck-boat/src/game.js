/**
 * The gameplay verbs: starting a run, rolling a shift, the per-frame
 * simulation (steering, currents, pickups/deliveries), and finishing a shift.
 */

import { CANAL_HW, PAIR_COLORS, SIZES } from './constants.js';
import { parcelsLeft, parcelValue } from './state.js';
import { openMap, showSummary } from './ui.js';
import { clamp, closestOnSeg, dist2, lerp, projX, projY, shuffle, TAU, unproj } from './util.js';
import { generateWorld, pathDist } from './world.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Dock} Dock */
/** @typedef {import('./state.js').Parcel} Parcel */
/** @typedef {import('./state.js').Edge} Edge */
/** @typedef {import('./audio.js').Audio} Audio */

/**
 * First user gesture: clock in and roll the first shift. World gen waits for
 * this so each run gets fresh canals.
 *
 * @param {State} state
 * @param {Audio} audio
 */
export function begin(state, audio) {
	if (state.started) return;
	state.started = true;
	state.els.intro.style.display = 'none';
	audio.unlock();
	newShift(state);
}

/**
 * Roll a new world and job list, park the duck at the start node, and open
 * the planning map. `sameShift` re-rolls the current shift (regen / size
 * change) and keeps the running stats.
 *
 * @param {State} state
 * @param {boolean} [sameShift]
 */
export function newShift(state, sameShift) {
	const world = generateWorld(state.shift, state.mapSize);
	state.world = world;
	state.parcels = [];
	const N = Math.min(world.docks.length, SIZES[state.mapSize].baseJobs + state.shift);
	/* Not every critter should be both ends of a job. Only ~70% of the docks
	   mail anything, and receivers are drawn from the non-senders first, so a
	   shift has a few send-only and a few receive-only residents instead of one
	   big round robin. A busy sender covers the shortfall with a second parcel
	   (the dock markers and plan bubbles already stack). */
	const shuffled = shuffle(world.docks.slice());
	const senderCount = clamp(
		Math.ceil(shuffled.length * 0.7),
		1,
		Math.max(1, shuffled.length - 1),
	);
	const senders = shuffled.slice(0, senderCount);
	const receivers = shuffle(shuffled.slice(senderCount)).concat(shuffle(senders.slice()));
	let ci = 0,
		ri = 0;
	for (let i = 0; i < N; i++) {
		const from = /** @type {Dock} */ (senders[i % senderCount]);
		// never mail to yourself — take the next receiver along
		let to = /** @type {Dock} */ (receivers[ri++ % receivers.length]);
		for (let guard = 0; to === from && guard < receivers.length; guard++) {
			to = /** @type {Dock} */ (receivers[ri++ % receivers.length]);
		}
		const d = pathDist(world, from.edge.a.id, to.edge.a.id) + 60;
		const base = 4 + Math.round(d / 55);
		state.parcels.push({
			item: from.animal.sends,
			from,
			to,
			sender: from.animal,
			receiver: to.animal,
			color: /** @type {string} */ (PAIR_COLORS[ci++ % PAIR_COLORS.length]),
			base,
			tip0: Math.max(3, Math.round(base * 1.1)),
			age: 0,
			state: 'waiting',
		});
	}
	const duck = state.duck;
	duck.x = world.start.x;
	duck.y = world.start.y;
	duck.vx = duck.vy = 0;
	state.cam.x = projX(duck.x, duck.y);
	state.cam.y = projY(duck.x, duck.y);
	state.ripples.length = 0;
	state.floaters.length = 0;
	state.combo = 0;
	state.lastDelivery = -1e9;
	if (!sameShift) state.stats = { earned: 0, tips: 0, bestCombo: 0, playTime: 0 };
	state.selectedParcel = null;
	state.hudDirty = true;
	openMap(state);
}

/**
 * The canal edge nearest a world point.
 *
 * @param {Edge[]} edges
 * @param {number} x
 * @param {number} y
 * @returns {{ e: Edge | null, c: ReturnType<typeof closestOnSeg> | null, d: number }}
 */
export function nearestEdge(edges, x, y) {
	/** @type {Edge | null} */
	let best = null;
	/** @type {ReturnType<typeof closestOnSeg> | null} */
	let bestC = null;
	let bestD = Infinity;
	for (const e of edges) {
		const c = closestOnSeg(x, y, e.a.x, e.a.y, e.b.x, e.b.y);
		if (c.d < bestD) {
			bestD = c.d;
			best = e;
			bestC = c;
		}
	}
	return { e: best, c: bestC, d: bestD };
}

/**
 * One simulation step.
 *
 * @param {State} state
 * @param {number} dt Seconds.
 * @param {number} now Milliseconds (RAF timestamp), for combo timing.
 * @param {Audio} audio
 */
export function update(state, dt, now, audio) {
	const world = state.world;
	if (!world) return;
	const duck = state.duck;
	state.stats.playTime += dt;
	for (const p of state.parcels) if (p.state !== 'done') p.age += dt;

	{
		/* steering */
		let ax = 0,
			ay = 0,
			thrust = false;
		if (duck.paddling) {
			// direction = drag vector from the anchor (where the finger first landed)
			const sx = duck.tx - duck.anchorX,
				sy = duck.ty - duck.anchorY;
			const dead = 10; // small movements do nothing (steady rest)
			const mag = Math.hypot(sx, sy);
			if (mag > dead) {
				const wd = unproj(sx, sy);
				const m = Math.hypot(wd.x, wd.y) || 1;
				ax = wd.x / m;
				ay = wd.y / m;
				thrust = true;
			}
		}
		let kx = 0,
			ky = 0;
		if (state.keys.has('arrowleft') || state.keys.has('a')) kx -= 1;
		if (state.keys.has('arrowright') || state.keys.has('d')) kx += 1;
		if (state.keys.has('arrowup') || state.keys.has('w')) ky -= 1;
		if (state.keys.has('arrowdown') || state.keys.has('s')) ky += 1;
		if (kx || ky) {
			const wd = unproj(kx, ky);
			const m = Math.hypot(wd.x, wd.y) || 1;
			ax = wd.x / m;
			ay = wd.y / m;
			thrust = true;
		}

		const PADDLE = 265,
			MAXV = 265;
		if (thrust) {
			duck.vx += ax * PADDLE * dt;
			duck.vy += ay * PADDLE * dt;
		}

		/* current: only flow edges push — strong ride, weak resistance.
		   Paddling against the flow cuts its force so you can always escape a highway. */
		const ne = nearestEdge(world.edges, duck.x, duck.y);
		if (ne.e && ne.e.flowSpeed && ne.d < CANAL_HW) {
			const dx = (ne.e.b.x - ne.e.a.x) / ne.e.len,
				dy = (ne.e.b.y - ne.e.a.y) / ne.e.len;
			const fade = 1 - (ne.d / CANAL_HW) * 0.7;
			const opposing = thrust && (ax * dx + ay * dy) * ne.e.flowDir < 0;
			const k = opposing ? 1.15 : 1.7;
			// slack water near junctions: you can always cross a highway or turn off it
			const dNode = Math.min(
				Math.hypot(duck.x - ne.e.a.x, duck.y - ne.e.a.y),
				Math.hypot(duck.x - ne.e.b.x, duck.y - ne.e.b.y),
			);
			const slack = 0.25 + 0.75 * clamp((dNode - 16) / 40, 0, 1);
			duck.vx += dx * ne.e.flowDir * ne.e.flowSpeed * fade * slack * dt * k;
			duck.vy += dy * ne.e.flowDir * ne.e.flowSpeed * fade * slack * dt * k;
		}

		const drag = thrust ? 2.2 : 0.55;
		const f = Math.exp(-drag * dt);
		duck.vx *= f;
		duck.vy *= f;
		const sp = Math.hypot(duck.vx, duck.vy);
		if (sp > MAXV) {
			duck.vx *= MAXV / sp;
			duck.vy *= MAXV / sp;
		}
		duck.x += duck.vx * dt;
		duck.y += duck.vy * dt;

		/* stay in the water */
		const cl = nearestEdge(world.edges, duck.x, duck.y);
		const limit = CANAL_HW - 9;
		if (cl.c && cl.d > limit) {
			const nx = (duck.x - cl.c.x) / (cl.d || 1),
				ny = (duck.y - cl.c.y) / (cl.d || 1);
			duck.x = cl.c.x + nx * limit;
			duck.y = cl.c.y + ny * limit;
			const dot = duck.vx * nx + duck.vy * ny;
			if (dot > 0) {
				duck.vx -= nx * dot * 1.4;
				duck.vy -= ny * dot * 1.4;
			}
		}

		/* heading + wake */
		if (sp > 6) {
			const target = Math.atan2(projY(duck.vx, duck.vy), projX(duck.vx, duck.vy));
			let d = target - duck.heading;
			while (d > Math.PI) d -= TAU;
			while (d < -Math.PI) d += TAU;
			duck.heading += d * Math.min(1, dt * 8);
		}
		if (thrust && Math.random() < dt * 22) {
			state.ripples.push({ x: duck.x, y: duck.y, t: 0 });
		}
	}

	for (let i = state.ripples.length - 1; i >= 0; i--) {
		const r = /** @type {import('./state.js').Ripple} */ (state.ripples[i]);
		r.t += dt;
		if (r.t > 1.1) state.ripples.splice(i, 1);
	}
	for (let i = state.floaters.length - 1; i >= 0; i--) {
		const fl = /** @type {import('./state.js').Floater} */ (state.floaters[i]);
		fl.t += dt;
		if (fl.t > 1.6) state.floaters.splice(i, 1);
	}

	/* pickups & deliveries */
	const R = 40;
	for (const p of state.parcels) {
		if (p.state === 'waiting') {
			if (dist2(duck.x, duck.y, p.from.x, p.from.y) < R * R) {
				p.state = 'carried';
				state.floaters.push({
					x: duck.x,
					y: duck.y,
					txt: p.item + ' aboard!',
					t: 0,
					col: '#2e342b',
				});
				audio.pickup();
				state.hudDirty = true;
				break;
			}
		} else if (p.state === 'carried') {
			if (dist2(duck.x, duck.y, p.to.x, p.to.y) < R * R) {
				const tipPart = parcelValue(p) - p.base;
				let pay = parcelValue(p);
				if (now - state.lastDelivery < 12000) {
					state.combo++;
					pay += state.combo * 2;
					state.stats.bestCombo = Math.max(state.stats.bestCombo, state.combo);
				} else state.combo = 0;
				state.lastDelivery = now;
				state.money += pay;
				state.stats.earned += pay;
				state.stats.tips += tipPart + (state.combo ? state.combo * 2 : 0);
				p.state = 'done';
				state.floaters.push({
					x: duck.x,
					y: duck.y,
					txt: '+🪙' + pay + (state.combo ? ' ✨' : ''),
					t: 0,
					col: '#3f7d24',
				});
				audio.deliver();
				state.hudDirty = true;
				if (!parcelsLeft(state)) setTimeout(() => finishShift(state, audio), 700);
				break;
			}
		}
	}

	state.cam.x = lerp(state.cam.x, projX(duck.x, duck.y), Math.min(1, dt * 4));
	state.cam.y = lerp(state.cam.y, projY(duck.x, duck.y), Math.min(1, dt * 4));
}

/**
 * All parcels delivered: pause and show the summary card.
 *
 * @param {State} state
 * @param {Audio} audio
 */
export function finishShift(state, audio) {
	state.paused = true;
	showSummary(state);
	audio.done();
}
