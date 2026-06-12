import { describe, expect, it } from 'vitest';

import { computeCamera, snapPose } from '../../public/panda-roll/src/camera.js';
import { makeCourse, makePlayingState } from './helpers.js';

/**
 * Run the damped camera until it settles on a steady state.
 *
 * @param {import('../../public/panda-roll/src/state.js').State} state
 * @returns {import('../../public/panda-roll/src/camera.js').CameraPose}
 */
function settle(state) {
	let pose = snapPose(state);
	for (let i = 0; i < 600; i++) pose = computeCamera(pose, state, 1 / 60);
	return pose;
}

describe('chase camera', () => {
	it('pulls back and widens FOV as speed climbs (spec §6)', () => {
		const slow = makePlayingState(makeCourse());
		slow.panda.vz = 4;
		const fast = makePlayingState(makeCourse());
		fast.panda.vz = 28;
		const slowPose = settle(slow);
		const fastPose = settle(fast);
		const dist = (/** @type {{x:number,y:number,z:number}} */ p, /** @type {any} */ s) =>
			Math.hypot(p.x - s.panda.x, p.z - s.panda.z);
		expect(dist(fastPose, fast)).toBeGreaterThan(dist(slowPose, slow));
		expect(fastPose.fov).toBeGreaterThan(slowPose.fov);
	});

	it('rises and widens during glide to show landing options', () => {
		const roll = makePlayingState(makeCourse());
		roll.panda.vz = 12;
		const glide = makePlayingState(makeCourse());
		glide.panda.vz = 12;
		glide.panda.form = 'glide';
		const rollPose = settle(roll);
		const glidePose = settle(glide);
		expect(glidePose.y - glide.panda.y).toBeGreaterThan(rollPose.y - roll.panda.y);
	});

	it('damps toward the target instead of snapping', () => {
		const state = makePlayingState(makeCourse());
		state.panda.vz = 20;
		const start = snapPose(state);
		const one = computeCamera(start, state, 1 / 60);
		const settled = settle(state);
		// One frame moves part of the way, not all of it.
		expect(Math.abs(one.z - start.z)).toBeLessThan(Math.abs(settled.z - start.z));
	});

	it('looks ahead of the panda along its travel direction', () => {
		const state = makePlayingState(makeCourse());
		state.panda.vz = 15;
		const pose = settle(state);
		expect(pose.lz).toBeGreaterThan(state.panda.z + 2);
		expect(pose.z).toBeLessThan(state.panda.z);
	});
});
