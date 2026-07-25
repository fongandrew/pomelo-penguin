/**
 * Turns a Level (levels.js) into a live Matter world on the state: engine,
 * island/rock/urchin bodies, the hamster, hazard runtime state, tray
 * inventory, and the collision bookkeeping that feeds `state.touching`.
 * Rebuild is idempotent — call it again to restart the level.
 */

import { ISLAND_TOP_Y, WATER_Y } from './constants.js';
import { matter } from './matter.js';
import { pinnedCamY } from './state.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./matter.js').GameBody} GameBody */

/** Rocks and urchins share a fixed underwater base so only `top` varies. */
export const ROCK_BASE_Y = WATER_Y + 59;

/**
 * @param {import('matter-js').Pair} pair
 * @param {GameBody} b
 * @returns {GameBody | null}
 */
function otherOf(pair, b) {
	if (pair.bodyA === b) return /** @type {GameBody} */ (pair.bodyB);
	if (pair.bodyB === b) return /** @type {GameBody} */ (pair.bodyA);
	return null;
}

/**
 * (Re)build the physics world for `state.level`. Resets everything per-run:
 * checkpoint, inventory, hazards, camera, clocks.
 *
 * @param {State} state
 */
export function buildWorld(state) {
	const { Engine, Bodies, Body, Composite, Events } = matter();
	const level = state.level;

	if (state.engine) {
		Composite.clear(state.engine.world, false);
		Events.off(state.engine, '', /** @type {never} */ (undefined));
	}

	const engine = Engine.create();
	engine.gravity.y = 1;
	engine.positionIterations = 16;
	engine.velocityIterations = 12;
	state.engine = engine;
	const world = engine.world;

	// Islands — the first is the start, the last carries the finish flag.
	level.islands.forEach((isle, i) => {
		const b = /** @type {GameBody} */ (
			Bodies.rectangle(isle.x, WATER_Y + 90, isle.hw * 2 + 6, 240, {
				isStatic: true,
				friction: level.ice ? 0.02 : 1.0,
			})
		);
		b.gIsland = i;
		if (level.ice) b.gIce = true;
		if (i === level.islands.length - 1) b.gFinish = true;
		Composite.add(world, b);
	});

	// Climbing rocks.
	for (const rock of level.rocks) {
		const h = ROCK_BASE_Y - rock.top;
		const b = /** @type {GameBody} */ (
			Bodies.rectangle(rock.x, (rock.top + ROCK_BASE_Y) / 2, 40, h, {
				isStatic: true,
				friction: level.ice ? 0.02 : 1.0,
			})
		);
		b.gRock = true;
		if (level.ice) b.gIce = true;
		Composite.add(world, b);
	}

	// Spiky urchins at the waterline — items can rest on them, the hamster can't.
	for (const u of level.urchins) {
		const b = /** @type {GameBody} */ (
			Bodies.rectangle(u.x, WATER_Y + 4, 46, 28, { isStatic: true, friction: 1.0 })
		);
		b.gUrchin = true;
		Composite.add(world, b);
	}

	// Seabed + side walls.
	Composite.add(world, [
		Bodies.rectangle(level.worldW / 2, WATER_Y + 250, level.worldW, 80, { isStatic: true }),
		Bodies.rectangle(-30, 300, 60, 1200, { isStatic: true }),
		Bodies.rectangle(level.worldW + 30, 300, 60, 1200, { isStatic: true }),
	]);

	// The hamster.
	const start = /** @type {import('./levels.js').IslandSpec} */ (level.islands[0]);
	const ham = /** @type {GameBody} */ (
		Bodies.rectangle(start.x, WATER_Y - 100, 30, 34, {
			density: 0.0015,
			friction: 2.0,
			frictionStatic: 12,
			frictionAir: 0.012,
			restitution: 0,
			chamfer: { radius: 6 },
		})
	);
	Body.setInertia(ham, Infinity);
	Composite.add(world, ham);
	state.ham = ham;

	// Contact bookkeeping.
	state.touching = new Set();
	Events.on(engine, 'collisionStart', (e) => {
		for (const pair of e.pairs) {
			const o = otherOf(pair, ham);
			if (o) state.touching.add(o);
		}
	});
	Events.on(engine, 'collisionEnd', (e) => {
		for (const pair of e.pairs) {
			const o = otherOf(pair, ham);
			if (o) state.touching.delete(o);
		}
	});

	// Hazard runtime state.
	state.sharks = level.sharks.map((s) => ({
		x0: s.x0,
		x1: s.x1,
		x: (s.x0 + s.x1) / 2,
		dir: 1,
		v: 0.7,
		state: /** @type {'swim'} */ ('swim'),
		t: 0,
		cool: 0,
		face: 1,
	}));
	state.fish = level.fish.map((f) => ({
		x: f.x,
		period: f.period,
		phase: f.phase,
		r: 16,
		up: false,
		y: WATER_Y,
		p: 0,
	}));
	state.crabs = [];
	state.volcanoes = [];
	level.islands.forEach((isle, i) => {
		if (isle.crab) state.crabs.push({ island: i, x: isle.x, dir: 1, cool: 0 });
		if (isle.volcano) {
			state.volcanoes.push({
				island: i,
				period: isle.volcano.period,
				phase: isle.volcano.phase,
				state: 'calm',
				p: 0,
			});
		}
	});
	state.windState = 'calm';
	state.windPushed = false;

	// Per-run resets.
	state.inv = { ...level.kit };
	state.checkpoint = 0;
	state.invuln = 0;
	state.coyote = 0;
	state.gEst = 0.28;
	state.prevVy = 0;
	state.timeMs = 0;
	state.charging = null;
	state.drag = null;
	state.pan = null;
	state.cam = { x: 0, y: 0, z: 1, follow: true };
	state.cam.y = pinnedCamY(state) ?? 0;
	state.particles = [];
	state.sparkles = [];
	makeAmbient(state);
}

/**
 * Background drift: fish silhouettes in temperate seas, snowflakes in the
 * Arctic sky.
 *
 * @param {State} state
 */
export function makeAmbient(state) {
	const { level, rng } = state;
	state.ambient = [];
	if (level.theme.ambient === 'snow') {
		for (let i = 0; i < 46; i++) {
			state.ambient.push({
				x: rng() * level.worldW,
				y: rng() * WATER_Y,
				s: 0.5 + rng() * 0.7,
				dir: rng() < 0.5 ? -1 : 1,
				v: 0.25 + rng() * 0.5,
			});
		}
	} else {
		for (let i = 0; i < 12; i++) {
			state.ambient.push({
				x: rng() * level.worldW,
				y: WATER_Y + 60 + rng() * 90,
				s: 0.5 + rng() * 0.5,
				dir: rng() < 0.5 ? -1 : 1,
				v: 0.2 + rng() * 0.4,
			});
		}
	}
}

/**
 * Where the hamster stands on a given island (respawn/start position).
 *
 * @param {State} state
 * @param {number} islandIndex
 * @returns {{ x: number, y: number }}
 */
export function islandPerch(state, islandIndex) {
	const isle = /** @type {import('./levels.js').IslandSpec} */ (state.level.islands[islandIndex]);
	return { x: isle.x, y: ISLAND_TOP_Y - 40 };
}
