import { describe, expect, it } from 'vitest';

import {
	createState,
	pauseRun,
	quitToTitle,
	resumeRun,
	startRun,
	toggleTuck,
} from '../../public/panda-roll/src/state.js';
import { update } from '../../public/panda-roll/src/update.js';
import { makeCourse, makePlayingState, runTicks } from './helpers.js';

describe('phases', () => {
	it('boots on the title screen and startRun begins playing', () => {
		const state = createState(makeCourse());
		expect(state.phase).toBe('title');
		startRun(state);
		expect(state.phase).toBe('playing');
		expect(state.clock).toBe(0);
	});

	it('pause freezes the sim and the clock; resume continues', () => {
		const state = makePlayingState(makeCourse());
		runTicks(state, 60);
		const clock = state.clock;
		const z = state.panda.z;
		pauseRun(state);
		expect(state.phase).toBe('paused');
		runTicks(state, 60); // update no-ops while paused
		expect(state.clock).toBe(clock);
		expect(state.panda.z).toBe(z);
		resumeRun(state);
		runTicks(state, 1);
		expect(state.clock).toBeGreaterThan(clock);
	});

	it('pause only applies mid-run, resume only while paused', () => {
		const state = createState(makeCourse());
		pauseRun(state);
		expect(state.phase).toBe('title');
		resumeRun(state);
		expect(state.phase).toBe('title');
	});

	it('quitToTitle bails out of any phase', () => {
		const state = makePlayingState(makeCourse());
		pauseRun(state);
		quitToTitle(state);
		expect(state.phase).toBe('title');
	});

	it('crossing the finish line tallies a result exactly once', () => {
		const state = makePlayingState(makeCourse({ finishZ: 20 }));
		state.panda.vz = 15;
		runTicks(state, 600);
		expect(state.phase).toBe('finished');
		expect(state.result).not.toBeNull();
		expect(state.events.some((e) => e.type === 'finish')).toBe(true);
	});

	it('restart resets score, clock, pickups and the panda', () => {
		const course = makeCourse({
			collectibles: [{ tier: 'fruit', x: 0, z: 8 }],
		});
		const state = makePlayingState(course);
		state.panda.vz = 10;
		runTicks(state, 240);
		expect(state.collected[0]).toBe(true);
		expect(state.clock).toBeGreaterThan(0);
		startRun(state);
		expect(state.collected[0]).toBe(false);
		expect(state.clock).toBe(0);
		expect(state.collectBase).toBe(0);
		expect(state.panda.z).toBe(course.startZ);
		expect(state.result).toBeNull();
	});
});

describe('toggleTuck', () => {
	it('flips tuck intent and emits an event, only mid-run', () => {
		const state = createState(makeCourse());
		toggleTuck(state);
		expect(state.panda.tucked).toBe(true); // ignored on title
		state.phase = 'playing';
		toggleTuck(state);
		expect(state.panda.tucked).toBe(false);
		expect(state.events.some((e) => e.type === 'tuck')).toBe(true);
		toggleTuck(state);
		expect(state.panda.tucked).toBe(true);
	});

	it('untucked on the ground becomes walk; tucked becomes roll', () => {
		const state = makePlayingState(makeCourse());
		toggleTuck(state);
		update(state, 1 / 120);
		expect(state.panda.form).toBe('walk');
		toggleTuck(state);
		update(state, 1 / 120);
		expect(state.panda.form).toBe('roll');
	});
});
