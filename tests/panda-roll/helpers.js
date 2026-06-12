/**
 * Shared stubs for panda-roll unit tests (not a test file). Builds minimal,
 * deterministic courses so physics assertions aren't entangled with the real
 * course's undulations.
 */

import { createState } from '../../public/panda-roll/src/state.js';
import { update } from '../../public/panda-roll/src/update.js';

/** @typedef {import('../../public/panda-roll/src/course.js').Course} Course */
/** @typedef {import('../../public/panda-roll/src/state.js').State} State */

/**
 * A bare course: constant slope, no waves/features, grass everywhere.
 *
 * @param {Partial<Course>} [overrides]
 * @returns {Course}
 */
export function makeCourse(overrides = {}) {
	return {
		name: 'Test Slope',
		length: 400,
		width: 26,
		drop: 60,
		valley: 0.12,
		waves: [],
		features: [],
		zones: [],
		collectibles: [],
		obstacles: [],
		pads: [],
		startZ: 6,
		finishZ: 380,
		parTime: 60,
		...overrides,
	};
}

/**
 * A flat course (no slope at all) — for friction/assist isolation.
 *
 * @param {Partial<Course>} [overrides]
 * @returns {Course}
 */
export function makeFlatCourse(overrides = {}) {
	return makeCourse({ drop: 0, ...overrides });
}

/**
 * State in the playing phase on the given course.
 *
 * @param {Course} course
 * @returns {State}
 */
export function makePlayingState(course) {
	const state = createState(course);
	state.phase = 'playing';
	return state;
}

/**
 * Run n fixed update ticks.
 *
 * @param {State} state
 * @param {number} n
 * @param {number} [dt]
 */
export function runTicks(state, n, dt = 1 / 120) {
	for (let i = 0; i < n; i++) update(state, dt);
}
