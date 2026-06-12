import { describe, expect, it } from 'vitest';

import { PHYS } from '../../public/panda-roll/src/constants.js';
import { stepPanda, turnRate } from '../../public/panda-roll/src/physics.js';
import { makeCourse, makeFlatCourse, makePlayingState, runTicks } from './helpers.js';

describe('turnRate', () => {
	it('is inversely proportional to speed (the core tension)', () => {
		expect(turnRate(0)).toBe(PHYS.steerBaseTurnRate);
		expect(turnRate(10)).toBeLessThan(turnRate(0));
		expect(turnRate(25)).toBeLessThan(turnRate(10));
	});

	it('never falls below the turn-rate floor', () => {
		expect(turnRate(1000)).toBeCloseTo(PHYS.steerBaseTurnRate * PHYS.steerMinTurnRate);
	});
});

describe('rolling', () => {
	it('accelerates downhill from rest under gravity alone', () => {
		const state = makePlayingState(makeCourse());
		runTicks(state, 120); // 1s
		expect(state.panda.vz).toBeGreaterThan(2);
		expect(state.panda.z).toBeGreaterThan(state.course.startZ + 1);
	});

	it('steering input curves the path and preserves momentum', () => {
		// steer +1 = the player's right = world -x (the camera chases along +z).
		/** @param {number} steer */
		const pulse = (steer) => {
			const state = makePlayingState(makeCourse());
			state.panda.vz = 12;
			state.input.steer = steer;
			runTicks(state, 60); // half-second pulse at speed
			return state;
		};
		const right = pulse(1);
		const left = pulse(-1);
		expect(right.panda.x).toBeLessThan(-0.5);
		expect(left.panda.x).toBeGreaterThan(0.5);
		// Turning rotates the velocity rather than scrubbing it away.
		expect(Math.hypot(right.panda.vx, right.panda.vz)).toBeGreaterThan(9);
	});

	it('turns wider at high speed than at low speed (same pulse)', () => {
		/** @param {number} vz */
		const heading = (vz) => {
			const state = makePlayingState(makeFlatCourse());
			state.panda.vz = vz;
			state.input.steer = 1;
			runTicks(state, 30); // quarter-second pulse
			return Math.abs(Math.atan2(state.panda.vx, state.panda.vz));
		};
		expect(heading(6)).toBeGreaterThan(heading(28) * 1.5);
	});

	it('keeps more speed on ice than on grass (friction multipliers)', () => {
		/** @param {string} surface */
		const coast = (surface) => {
			const state = makePlayingState(
				makeFlatCourse({
					zones: [{ x0: -13, x1: 13, z0: 0, z1: 400, surface }],
				}),
			);
			state.panda.vz = 20;
			runTicks(state, 240); // 2s of coasting on flat ground
			return state.panda.vz;
		};
		const onIce = coast('ice');
		const onGrass = coast('grass');
		const onMud = coast('mud');
		expect(onIce).toBeGreaterThan(onGrass);
		expect(onGrass).toBeGreaterThan(onMud);
	});

	it('reduces steering grip on ice', () => {
		/** @param {string} surface */
		const drift = (surface) => {
			const state = makePlayingState(
				makeFlatCourse({
					zones: [{ x0: -13, x1: 13, z0: 0, z1: 400, surface }],
				}),
			);
			state.panda.vz = 15;
			state.input.steer = 1;
			runTicks(state, 60);
			return Math.abs(state.panda.x);
		};
		expect(drift('ice')).toBeLessThan(drift('grass'));
	});

	it('boost strips add speed beyond coasting', () => {
		/** @param {string} surface */
		const run = (surface) => {
			const state = makePlayingState(
				makeFlatCourse({
					zones: [{ x0: -13, x1: 13, z0: 0, z1: 400, surface }],
				}),
			);
			state.panda.vz = 10;
			runTicks(state, 120);
			return state.panda.vz;
		};
		expect(run('boost')).toBeGreaterThan(run('grass') + 5);
	});

	it('nudges out of a near-stall on shallow ground (auto-assist)', () => {
		const state = makePlayingState(makeFlatCourse());
		expect(state.panda.vz).toBe(0);
		runTicks(state, 120);
		expect(state.panda.vz).toBeGreaterThan(0.5);
	});

	it('does not auto-assist on steep ground (real ditches stay sticky)', () => {
		// A pit wall: position the panda on the uphill side of a deep gaussian.
		const state = makePlayingState(
			makeFlatCourse({
				features: [{ type: 'bump', x: 0, z: 104, rx: 4, rz: 4, h: -3 }],
			}),
		);
		state.panda.z = 100;
		state.panda.y = -10; // settled by the first tick
		runTicks(state, 600, 1 / 120);
		// It may roll into the pit but can't power out the far side.
		expect(state.panda.z).toBeLessThan(108);
	});
});

describe('charged jump', () => {
	it('holding charges up and releasing launches', () => {
		const state = makePlayingState(makeFlatCourse());
		state.input.jumpHeld = true;
		runTicks(state, Math.round(PHYS.jumpChargeTime * 120) + 10);
		expect(state.panda.charge).toBeCloseTo(1);
		state.input.jumpHeld = false;
		runTicks(state, 1);
		expect(state.panda.grounded).toBe(false);
		expect(state.panda.vy).toBeGreaterThan(PHYS.jumpMax * 0.8);
		expect(state.events.some((e) => e.type === 'jump')).toBe(true);
	});

	it('a quick tap jumps lower than a full charge', () => {
		/** @param {number} holdTicks */
		const apex = (holdTicks) => {
			const state = makePlayingState(makeFlatCourse());
			state.input.jumpHeld = true;
			runTicks(state, holdTicks);
			state.input.jumpHeld = false;
			let top = 0;
			for (let i = 0; i < 240; i++) {
				runTicks(state, 1);
				top = Math.max(top, state.panda.y);
				if (state.panda.grounded) break;
			}
			return top;
		};
		expect(apex(2)).toBeLessThan(apex(120));
	});

	it('leaves the ground at a ramp lip with upward velocity', () => {
		const state = makePlayingState(
			makeCourse({
				features: [{ type: 'ramp', x: 0, z: 60, w: 10, len: 16, h: 5 }],
			}),
		);
		state.panda.vz = 18;
		state.panda.z = 40;
		let launched = false;
		for (let i = 0; i < 600 && !launched; i++) {
			runTicks(state, 1);
			if (!state.panda.grounded && state.panda.vy > 2) launched = true;
		}
		expect(launched).toBe(true);
	});
});

describe('glide and landings', () => {
	it('gliding falls slower than a tucked drop', () => {
		/** @param {boolean} tucked */
		const fallSpeed = (tucked) => {
			const state = makePlayingState(makeFlatCourse());
			state.panda.tucked = tucked;
			state.panda.grounded = false;
			state.panda.y = 40;
			runTicks(state, 60); // 0.5s of falling
			return -state.panda.vy;
		};
		expect(fallSpeed(false)).toBeLessThan(fallSpeed(true));
		expect(fallSpeed(false)).toBeLessThanOrEqual(PHYS.glideFallCap + 0.01);
	});

	it('glide has strong lateral authority', () => {
		const state = makePlayingState(makeFlatCourse());
		state.panda.tucked = false;
		state.panda.grounded = false;
		state.panda.y = 40;
		state.input.steer = 1;
		runTicks(state, 60);
		expect(Math.abs(state.panda.vx)).toBeGreaterThan(5);
	});

	it('tucked landings slam impact into roll speed; untucked plop into walk', () => {
		/** @param {boolean} tucked */
		const landSpeed = (tucked) => {
			const state = makePlayingState(makeFlatCourse());
			state.panda.tucked = tucked;
			state.panda.grounded = false;
			state.panda.y = 12;
			state.panda.vy = -14;
			state.panda.vz = 10;
			// Tick until touchdown (gliding falls much slower than dropping),
			// plus one tick so the grounded form is derived.
			for (let i = 0; i < 1200 && !state.panda.grounded; i++) runTicks(state, 1);
			expect(state.panda.grounded).toBe(true);
			runTicks(state, 1);
			return { speed: state.panda.vz, form: state.panda.form };
		};
		const slam = landSpeed(true);
		const plop = landSpeed(false);
		expect(slam.speed).toBeGreaterThan(10); // converted impact
		expect(plop.speed).toBeLessThan(4);
		expect(plop.form).toBe('walk');
	});
});

describe('walk (recovery)', () => {
	it('waddles forward slowly and can climb where a roll stalls', () => {
		const state = makePlayingState(makeFlatCourse());
		state.panda.tucked = false;
		runTicks(state, 240);
		expect(state.panda.form).toBe('walk');
		expect(state.panda.vz).toBeCloseTo(PHYS.walkSpeed, 0);
		expect(state.panda.z).toBeGreaterThan(state.course.startZ + 3);
	});

	it('walk escapes a pit that a roll cannot', () => {
		const pit = () =>
			makeFlatCourse({
				features: [{ type: 'bump', x: 0, z: 12, rx: 4, rz: 4, h: -3 }],
			});
		// Rolled in, stuck at the bottom.
		const rolled = makePlayingState(pit());
		rolled.panda.z = 12;
		rolled.panda.y = -10;
		runTicks(rolled, 1200);
		expect(rolled.panda.z).toBeLessThan(18);
		// Untuck and walk out.
		const walker = makePlayingState(pit());
		walker.panda.z = 12;
		walker.panda.y = -10;
		walker.panda.tucked = false;
		runTicks(walker, 1200);
		expect(walker.panda.z).toBeGreaterThan(18);
	});
});

describe('pads, obstacles, walls', () => {
	it('bounce pads launch regardless of charge', () => {
		const state = makePlayingState(
			makeFlatCourse({ pads: [{ x: 0, z: 12, r: 2.2, strength: 14 }] }),
		);
		state.panda.vz = 8;
		let bounced = false;
		for (let i = 0; i < 240 && !bounced; i++) {
			runTicks(state, 1);
			bounced = state.events.some((e) => e.type === 'bounce');
		}
		expect(bounced).toBe(true);
		expect(state.panda.grounded).toBe(false);
		expect(state.panda.vy).toBeCloseTo(14, 0);
	});

	it('hitting a rock scrubs speed but never stops the run', () => {
		const state = makePlayingState(
			makeFlatCourse({ obstacles: [{ type: 'rock', x: 0, z: 20, r: 1.1, h: 1.4 }] }),
		);
		state.panda.vz = 20;
		let hit = false;
		for (let i = 0; i < 240 && !hit; i++) {
			runTicks(state, 1);
			hit = state.events.some((e) => e.type === 'hit');
			state.events.length = 0;
		}
		expect(hit).toBe(true);
		expect(Math.hypot(state.panda.vx, state.panda.vz)).toBeLessThan(12);
		expect(state.phase).toBe('playing');
	});

	it('a high jump clears an obstacle without collision', () => {
		const state = makePlayingState(
			makeFlatCourse({ obstacles: [{ type: 'log', x: 0, z: 20, r: 0.5, h: 1, len: 6 }] }),
		);
		state.panda.z = 19.5;
		state.panda.y = 6; // sailing over
		state.panda.grounded = false;
		state.panda.vz = 10;
		runTicks(state, 5);
		expect(state.events.some((e) => e.type === 'hit')).toBe(false);
	});

	it('course walls reflect and keep the panda in bounds', () => {
		const state = makePlayingState(makeFlatCourse());
		state.panda.vx = 50;
		state.panda.vz = 5;
		runTicks(state, 240);
		const lim = state.course.width / 2;
		expect(Math.abs(state.panda.x)).toBeLessThanOrEqual(lim);
	});
});

describe('stepPanda direct', () => {
	it('tracks the surface id under the panda', () => {
		const state = makePlayingState(
			makeFlatCourse({ zones: [{ x0: -13, x1: 13, z0: 0, z1: 400, surface: 'gravel' }] }),
		);
		stepPanda(state, 1 / 120);
		expect(state.panda.surface).toBe('gravel');
	});
});
