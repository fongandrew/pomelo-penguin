/**
 * Chase camera (spec §6): behind and above the ball, pulling back and widening
 * FOV with speed, easing higher/wider during glide. Pure math — render.js
 * applies the pose to the three.js camera — so the damping and pullback
 * curves are unit-testable.
 */

/** @typedef {import('./state.js').State} State */

/**
 * @typedef {object} CameraPose
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} lx  Look-at target.
 * @property {number} ly
 * @property {number} lz
 * @property {number} fov
 */

const BASE_FOV = 58;

/**
 * An undamped pose for the current panda position — used to seed the camera
 * at boot and on restarts so it doesn't fly across the course.
 *
 * @param {State} state
 * @returns {CameraPose}
 */
export function snapPose(state) {
	const p = state.panda;
	return {
		x: p.x,
		y: p.y + 4,
		z: p.z - 7.5,
		lx: p.x,
		ly: p.y + 1,
		lz: p.z + 7,
		fov: BASE_FOV,
	};
}

/**
 * Advance the damped chase pose by one frame.
 *
 * @param {CameraPose} prev
 * @param {State} state
 * @param {number} dt
 * @returns {CameraPose}
 */
export function computeCamera(prev, state, dt) {
	const p = state.panda;
	const speed = Math.hypot(p.vx, p.vz);
	const gliding = p.form === 'glide';

	// Follow the horizontal travel direction (falls back to straight downhill).
	let dirX = 0;
	let dirZ = 1;
	if (speed > 2) {
		dirX = p.vx / speed;
		dirZ = p.vz / speed;
	}

	// The title screen frames the hill from higher and further back.
	const title = state.phase === 'title';
	const back = (title ? 13 : 7.5) + speed * 0.22 + (gliding ? 2.5 : 0);
	const height = (title ? 7 : 4) + speed * 0.05 + (gliding ? 2 : 0);
	const lead = 7;

	const tx = p.x - dirX * back;
	const ty = p.y + height;
	const tz = p.z - dirZ * back;

	const kPos = 1 - Math.exp(-5 * dt);
	const kLook = 1 - Math.exp(-9 * dt);
	const targetFov = Math.min(80, BASE_FOV + speed * 0.55);

	return {
		x: prev.x + (tx - prev.x) * kPos,
		y: prev.y + (ty - prev.y) * kPos,
		z: prev.z + (tz - prev.z) * kPos,
		lx: prev.lx + (p.x + dirX * lead - prev.lx) * kLook,
		ly: prev.ly + (p.y + 1 - prev.ly) * kLook,
		lz: prev.lz + (p.z + dirZ * lead - prev.lz) * kLook,
		fov: prev.fov + (targetFov - prev.fov) * kPos,
	};
}
