/**
 * Hazard simulation. Each updater advances its hazard and reports what
 * happened to the hamster as a `HazardEvent` (or null) — game.js decides how
 * to react (respawn, toast, sound). Deadly checks are skipped while the
 * post-respawn invulnerability blink is active. The cycle-phase helpers
 * (windPhase / volcanoPhase) are pure so tests can pin the timings.
 */

import {
	CRAB_COOL_MS,
	CRAB_KNOCK_VX,
	CRAB_KNOCK_VY,
	CRAB_RANGE,
	ISLAND_TOP_Y,
	SHARK_LOW,
	SHARK_RANGE,
	VOLCANO_ERUPT_AT,
	VOLCANO_WARN_AT,
	WATER_Y,
	WAVE_WASH_PUSH,
	WAVE_WASH_RANGE,
} from './constants.js';
import { matter } from './matter.js';
import { onSolidGround, sheltered, waveCrestX } from './physics.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./matter.js').GameBody} GameBody */
/** @typedef {import('./levels.js').IslandSpec} IslandSpec */

/**
 * @typedef {object} HazardEvent
 * @property {'lose' | 'pinch'} type `pinch` = crab; sends the hamster back one island.
 * @property {string} title
 * @property {string} msg
 * @property {number} [island] Pinch only — the crab's island index.
 */

/**
 * @param {State} state
 * @param {number} dt
 * @returns {HazardEvent | null}
 */
export function updateSharks(state, dt) {
	const ham = state.ham;
	if (!ham) return null;
	let event = null;
	for (const s of state.sharks) {
		if (s.cool > 0) s.cool -= dt;
		if (s.state === 'swim') {
			s.x += s.dir * s.v * dt * 0.06;
			if (s.x > s.x1) {
				s.x = s.x1;
				s.dir = -1;
			}
			if (s.x < s.x0) {
				s.x = s.x0;
				s.dir = 1;
			}
			if (
				s.cool <= 0 &&
				state.invuln <= 0 &&
				Math.abs(ham.position.x - s.x) < SHARK_RANGE &&
				ham.position.y > SHARK_LOW
			) {
				s.state = 'lunge';
				s.t = 0;
				s.face = ham.position.x >= s.x ? 1 : -1;
			}
		} else {
			s.t += dt / 700;
			if (
				s.t >= 0.4 &&
				s.t < 0.5 &&
				state.invuln <= 0 &&
				Math.abs(ham.position.x - s.x) < SHARK_RANGE + 25 &&
				ham.position.y > SHARK_LOW - 10
			) {
				event = { type: 'lose', title: 'Chomp!', msg: 'The shark got the hamster!' };
			}
			if (s.t >= 1) {
				s.state = 'swim';
				s.cool = 1400;
			}
		}
	}
	return /** @type {HazardEvent | null} */ (event);
}

/**
 * @param {State} state
 * @returns {HazardEvent | null}
 */
export function updateFish(state) {
	const ham = state.ham;
	if (!ham) return null;
	let event = null;
	for (const f of state.fish) {
		const p = (state.timeMs / f.period + f.phase) % 1;
		f.p = p;
		f.up = p < 0.55;
		f.y = f.up ? WATER_Y - Math.sin((p / 0.55) * Math.PI) * 150 : WATER_Y + 12;
		if (
			f.up &&
			state.invuln <= 0 &&
			Math.hypot(ham.position.x - f.x, ham.position.y - f.y) < f.r + 15
		) {
			event = {
				type: 'lose',
				title: 'Sploosh!',
				msg: 'A jumping fish knocked the hamster in!',
			};
		}
	}
	return /** @type {HazardEvent | null} */ (event);
}

/**
 * Crabs patrol their island's top and pinch. A pinch isn't deadly, but
 * game.js sends the hamster back to the island BEFORE the crab's, so he can
 * never respawn straight into the same claws. (Standing on a crate above the
 * island is out of pinch reach — stack to pass safely.)
 *
 * @param {State} state
 * @param {number} dt
 * @returns {HazardEvent | null}
 */
export function updateCrabs(state, dt) {
	const { Body } = matter();
	const ham = state.ham;
	if (!ham) return null;
	let event = null;
	for (const c of state.crabs) {
		const isle = /** @type {IslandSpec} */ (state.level.islands[c.island]);
		const lo = isle.x - isle.hw + 14;
		const hi = isle.x + isle.hw - 14;
		c.x += c.dir * dt * 0.028;
		if (c.x > hi) {
			c.x = hi;
			c.dir = -1;
		}
		if (c.x < lo) {
			c.x = lo;
			c.dir = 1;
		}
		if (c.cool > 0) c.cool -= dt;
		const nearTop = ham.position.y > ISLAND_TOP_Y - 60 && ham.position.y < ISLAND_TOP_Y + 24;
		if (
			c.cool <= 0 &&
			state.invuln <= 0 &&
			nearTop &&
			Math.abs(ham.position.x - c.x) < CRAB_RANGE
		) {
			c.cool = CRAB_COOL_MS;
			const away = ham.position.x >= c.x ? 1 : -1;
			Body.setVelocity(ham, { x: away * CRAB_KNOCK_VX, y: -CRAB_KNOCK_VY });
			event = {
				type: 'pinch',
				island: c.island,
				title: 'Ouch!',
				msg: 'A crab pinched the hamster!',
			};
		}
	}
	return /** @type {HazardEvent | null} */ (event);
}

/**
 * Volcano cycle position → phase. Calm for most of the cycle, a smoking
 * warning, then the eruption.
 *
 * @param {number} p Cycle progress 0..1.
 * @returns {'calm' | 'warn' | 'erupt'}
 */
export function volcanoPhase(p) {
	if (p < VOLCANO_WARN_AT) return 'calm';
	if (p < VOLCANO_ERUPT_AT) return 'warn';
	return 'erupt';
}

/**
 * @param {State} state
 * @returns {HazardEvent | null}
 */
export function updateVolcanoes(state) {
	const ham = state.ham;
	let event = null;
	for (const v of state.volcanoes) {
		v.p = (state.timeMs / v.period + v.phase) % 1;
		v.state = volcanoPhase(v.p);
		if (!ham) continue;
		const isle = /** @type {IslandSpec} */ (state.level.islands[v.island]);
		const onIsland =
			Math.abs(ham.position.x - isle.x) < isle.hw + 12 &&
			ham.position.y > ISLAND_TOP_Y - 90 &&
			ham.position.y < ISLAND_TOP_Y + 30;
		if (v.state === 'erupt' && state.invuln <= 0 && onIsland) {
			event = { type: 'lose', title: 'Kaboom!', msg: 'The volcano erupted!' };
		}
	}
	return /** @type {HazardEvent | null} */ (event);
}

/**
 * Where in the wind cycle we are. The cycle is calm → warn (leaves rustle,
 * get ready!) → gust.
 *
 * @param {{ period: number, warn: number, gust: number }} wind
 * @param {number} timeMs
 * @returns {'calm' | 'warn' | 'gust'}
 */
export function windPhase(wind, timeMs) {
	const tp = timeMs % wind.period;
	if (tp < wind.period - wind.warn - wind.gust) return 'calm';
	if (tp < wind.period - wind.gust) return 'warn';
	return 'gust';
}

/**
 * Advance the wind cycle and, during a gust, shove the unsheltered hamster.
 * Placed items are NOT pushed — rafts stay put so the mechanic reads as "the
 * wind blows YOU off", and a tall crate upwind acts as shelter.
 *
 * @param {State} state
 */
export function updateWind(state) {
	const { Body, Composite } = matter();
	const wind = state.level.wind;
	const ham = state.ham;
	state.windPushed = false;
	if (!wind || !ham || !state.engine) {
		state.windState = 'calm';
		return;
	}
	state.windState = windPhase(wind, state.timeMs);
	if (state.windState !== 'gust') return;
	const blockers = /** @type {GameBody[]} */ (Composite.allBodies(state.engine.world)).filter(
		(b) => b.gItem || b.gRock,
	);
	if (sheltered(blockers, ham.position, wind.dir)) return;
	state.windPushed = true;
	// Airborne: a plain force works (no ground friction fighting it). Grounded
	// push is handled by updateGround, which owns the grip.
	if (state.touching.size === 0) {
		Body.applyForce(ham, ham.position, { x: wind.dir * wind.strength * ham.mass * 1.6, y: 0 });
	}
}

/**
 * Oscillating current: all submerged items are nudged toward a shared target
 * velocity, so the whole raft field drifts back and forth *together* (drifting
 * apart would be too cruel).
 *
 * @param {State} state
 */
export function applyCurrent(state) {
	const { Body, Composite } = matter();
	const cur = state.level.current;
	if (!cur || !state.engine) return;
	const target = Math.sin((state.timeMs / cur.period) * Math.PI * 2) * cur.strength;
	for (const body of Composite.allBodies(state.engine.world)) {
		const b = /** @type {GameBody} */ (body);
		if (!b.gItem) continue;
		if (state.drag && state.drag.b === b) continue;
		if (b.bounds.max.y < WATER_Y) continue;
		const f = (target - b.velocity.x) * b.mass * 0.002;
		Body.applyForce(b, b.position, { x: f, y: 0 });
	}
}

/**
 * Wave wash: while a crest passes, a hamster who isn't high enough above the
 * baseline waterline gets pushed along with the wave. Build taller stacks!
 *
 * @param {State} state
 */
export function applyWaveWash(state) {
	const { Body } = matter();
	const waves = state.level.waves;
	const ham = state.ham;
	if (!waves || !ham) return;
	// Solid land is safe — waves only wash rafts (and swimmers-to-be).
	if (onSolidGround(state.touching)) return;
	const crest = waveCrestX(state.level, state.timeMs);
	if (crest === null) return;
	const d = Math.abs(ham.position.x - crest);
	if (d > WAVE_WASH_RANGE) return;
	if (ham.position.y < WATER_Y - waves.height - 10) return;
	const falloff = 1 - d / WAVE_WASH_RANGE;
	Body.applyForce(ham, ham.position, {
		x: WAVE_WASH_PUSH * ham.mass * falloff * 0.01,
		y: 0,
	});
}
