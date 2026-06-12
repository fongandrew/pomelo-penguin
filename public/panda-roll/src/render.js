/**
 * three.js renderer: terrain mesh baked from the same heightfield the physics
 * samples, props from course data, the panda ball (squash & stretch, glide
 * pose, roll spin), pickup/slam pop rings, and the damped chase camera.
 *
 * Mobile-web budget (spec §10): no shadow maps (hemisphere + directional
 * light), DPR capped (lower on coarse pointers), one draw call per prop,
 * instanced bamboo, fog culling the far course. All sim state flows in via
 * `state` — this module never mutates gameplay.
 */

import * as THREE from '../vendor/three.module.min.js';
import { computeCamera, snapPose } from './camera.js';
import { collectibleWorldPos } from './collectibles.js';
import { PHYS } from './constants.js';
import { heightAt, surfaceAt } from './terrain.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./course.js').Course} Course */

const SKY = 0x9fd8ef;

/**
 * @typedef {object} Renderer
 * @property {(state: State, dt: number, now: number) => void} draw
 * @property {(w: number, h: number) => void} resize
 */

/**
 * Deterministic 0..1 hash for terrain color jitter.
 *
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function hash2(a, b) {
	const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
	return s - Math.floor(s);
}

/**
 * Build the renderer, or return null when WebGL isn't available (the sim and
 * HUD still run; e2e boot stays green on GL-less environments).
 *
 * @param {HTMLCanvasElement} canvas
 * @param {State} state
 * @returns {Renderer | null}
 */
export function createRenderer(canvas, state) {
	/** @type {THREE.WebGLRenderer} */
	let renderer;
	try {
		renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
	} catch (err) {
		console.warn('panda-roll: WebGL unavailable, running without visuals', err);
		return null;
	}
	const coarse =
		typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
	renderer.setPixelRatio(cappedDpr(window.devicePixelRatio, coarse));

	const scene = new THREE.Scene();
	scene.background = new THREE.Color(SKY);
	scene.fog = new THREE.Fog(SKY, 70, 190);

	scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x3a5f3a, 1.1));
	const sun = new THREE.DirectionalLight(0xfff2d9, 1.6);
	sun.position.set(30, 80, -40);
	scene.add(sun);

	const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 400);
	let pose = snapPose(state);

	const course = state.course;
	scene.add(buildTerrain(course));
	scene.add(buildBamboo(course));
	scene.add(buildGate(course, course.startZ + 4, 0x6fd86f));
	scene.add(buildGate(course, course.finishZ, 0xff5a5a, true));
	for (const o of course.obstacles) scene.add(buildObstacle(course, o));
	for (const pad of course.pads) scene.add(buildPad(course, pad));

	/** @type {THREE.Object3D[]} */
	const collectibleMeshes = [];
	for (const def of course.collectibles) {
		const mesh = buildCollectible(def.tier);
		const pos = collectibleWorldPos(course, def);
		mesh.position.set(pos.x, pos.y, pos.z);
		mesh.userData['baseY'] = pos.y;
		collectibleMeshes.push(mesh);
		scene.add(mesh);
	}

	const panda = buildPanda();
	scene.add(panda.root);

	// Blob shadow grounds the ball during air time.
	const blob = new THREE.Mesh(
		new THREE.CircleGeometry(0.9, 20),
		new THREE.MeshBasicMaterial({ color: 0x1c3a22, transparent: true, opacity: 0.35 }),
	);
	blob.rotation.x = -Math.PI / 2;
	scene.add(blob);

	// Reusable pop rings for pickups / slams / bounces.
	/** @type {{ mesh: THREE.Mesh, mat: THREE.MeshBasicMaterial, t: number }[]} */
	const pops = [];
	for (let i = 0; i < 6; i++) {
		const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });
		const mesh = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.08, 8, 24), mat);
		mesh.visible = false;
		scene.add(mesh);
		pops.push({ mesh, mat, t: 1 });
	}
	let nextPop = 0;

	/**
	 * @param {number} x
	 * @param {number} y
	 * @param {number} z
	 * @param {number} color
	 */
	function spawnPop(x, y, z, color) {
		const pop = pops[nextPop];
		nextPop = (nextPop + 1) % pops.length;
		if (!pop) return;
		pop.t = 0;
		pop.mesh.position.set(x, y, z);
		pop.mesh.visible = true;
		pop.mat.color.setHex(color);
	}

	/** @type {State['phase']} */
	let prevPhase = state.phase;

	/** @type {Renderer['draw']} */
	function draw(s, dt, now) {
		const p = s.panda;

		// Snap the camera when a run (re)starts so it doesn't fly across the hill.
		if (s.phase === 'playing' && prevPhase !== 'playing' && prevPhase !== 'paused') {
			pose = snapPose(s);
		}
		prevPhase = s.phase;

		// Panda transform: position, lateral tilt, squash & stretch, roll spin.
		panda.root.position.set(p.x, p.y, p.z);
		panda.tilt.rotation.z = Math.max(-0.45, Math.min(0.45, -p.vx * 0.02));
		const speed = Math.hypot(p.vx, p.vz);
		const charge = Math.max(0, p.charge);
		/** @type {[number, number, number]} */
		let target;
		if (p.form === 'glide') {
			target = [1.3, 0.55, 1.18];
		} else {
			const stretch = 1 + Math.min(0.22, speed * 0.006);
			target = [1 + charge * 0.22, (1 - charge * 0.35) / stretch, stretch];
		}
		const k = Math.min(1, 12 * dt);
		panda.squash.scale.x += (target[0] - panda.squash.scale.x) * k;
		panda.squash.scale.y += (target[1] - panda.squash.scale.y) * k;
		panda.squash.scale.z += (target[2] - panda.squash.scale.z) * k;
		panda.spin.rotation.x = p.spin;

		// Blob shadow tracks the ground under the ball.
		const groundY = heightAt(s.course, p.x, p.z);
		blob.position.set(p.x, groundY + 0.05, p.z);
		const hover = Math.max(0, p.y - PHYS.pandaRadius - groundY);
		blob.material.opacity = Math.max(0.06, 0.35 - hover * 0.04);
		blob.scale.setScalar(Math.max(0.5, 1 - hover * 0.05));

		// Collectible visibility + idle bob/spin.
		for (let i = 0; i < collectibleMeshes.length; i++) {
			const mesh = collectibleMeshes[i];
			if (!mesh) continue;
			const taken = s.collected[i] === true;
			if (mesh.visible === taken) mesh.visible = !taken;
			if (!taken && Math.abs(mesh.position.z - p.z) < 90) {
				mesh.rotation.y = now * 0.002 + i;
				mesh.position.y = mesh.userData['baseY'] + Math.sin(now * 0.003 + i) * 0.12;
			}
		}

		// Event-driven juice.
		for (const ev of s.events) {
			if (ev.type === 'pickup') {
				spawnPop(ev.x, ev.y, ev.z, ev.tier === 'fruit' ? 0xffffff : 0xffd23e);
			} else if (ev.type === 'land' && ev.slam) {
				spawnPop(p.x, groundY + 0.3, p.z, 0xd9c9a3);
			} else if (ev.type === 'bounce') {
				spawnPop(p.x, p.y, p.z, 0xff8ad8);
			}
		}
		for (const pop of pops) {
			if (pop.t >= 0.35) {
				pop.mesh.visible = false;
				continue;
			}
			pop.t += dt;
			const u = pop.t / 0.35;
			pop.mesh.scale.setScalar(0.6 + u * 1.8);
			pop.mesh.rotation.x = -Math.PI / 2;
			pop.mat.opacity = 0.8 * (1 - u);
		}

		// Chase camera, kept above the terrain.
		pose = computeCamera(pose, s, dt);
		const camGround = heightAt(s.course, pose.x, pose.z) + 1.2;
		const camY = Math.max(pose.y, camGround);
		camera.position.set(pose.x, camY, pose.z);
		camera.lookAt(pose.lx, pose.ly, pose.lz);
		if (Math.abs(camera.fov - pose.fov) > 0.05) {
			camera.fov = pose.fov;
			camera.updateProjectionMatrix();
		}

		renderer.render(scene, camera);
	}

	return {
		draw,
		resize(w, h) {
			renderer.setSize(w, h, false);
			camera.aspect = w / h;
			camera.updateProjectionMatrix();
		},
	};
}

/**
 * Terrain mesh sampled from the analytic heightfield, vertex-colored by
 * surface so material zones read at speed (spec §3 readability).
 *
 * @param {Course} course
 * @returns {THREE.Mesh}
 */
function buildTerrain(course) {
	const xHalf = course.width / 2 + 4;
	const step = 1;
	const xCount = Math.round((xHalf * 2) / step) + 1;
	const zCount = Math.round(course.length / step) + 1;
	const positions = new Float32Array(xCount * zCount * 3);
	const colors = new Float32Array(xCount * zCount * 3);
	const color = new THREE.Color();

	let v = 0;
	for (let iz = 0; iz < zCount; iz++) {
		const z = iz * step;
		for (let ix = 0; ix < xCount; ix++) {
			const x = -xHalf + ix * step;
			positions[v] = x;
			positions[v + 1] = heightAt(course, x, z);
			positions[v + 2] = z;
			const inPlay = Math.abs(x) <= course.width / 2;
			color.setHex(inPlay ? surfaceAt(course, x, z).color : 0x3f7a3a);
			const jitter = 0.92 + hash2(ix, iz) * 0.08;
			colors[v] = color.r * jitter;
			colors[v + 1] = color.g * jitter;
			colors[v + 2] = color.b * jitter;
			v += 3;
		}
	}

	const indices = new Uint32Array((xCount - 1) * (zCount - 1) * 6);
	let t = 0;
	for (let iz = 0; iz < zCount - 1; iz++) {
		for (let ix = 0; ix < xCount - 1; ix++) {
			const a = iz * xCount + ix;
			const b = a + 1;
			const c = a + xCount;
			const d = c + 1;
			indices[t++] = a;
			indices[t++] = c;
			indices[t++] = b;
			indices[t++] = b;
			indices[t++] = c;
			indices[t++] = d;
		}
	}

	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
	geo.setIndex(new THREE.BufferAttribute(indices, 1));
	geo.computeVertexNormals();
	return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

/**
 * Instanced bamboo stands lining the course edges for depth + speed read.
 *
 * @param {Course} course
 * @returns {THREE.InstancedMesh}
 */
function buildBamboo(course) {
	const spacing = 7;
	const perSide = Math.floor(course.length / spacing);
	const mesh = new THREE.InstancedMesh(
		new THREE.CylinderGeometry(0.16, 0.2, 1, 5),
		new THREE.MeshLambertMaterial({ color: 0x4c9a3f }),
		perSide * 2,
	);
	const m = new THREE.Matrix4();
	const pos = new THREE.Vector3();
	const quat = new THREE.Quaternion();
	const scale = new THREE.Vector3();
	let i = 0;
	for (let side = -1; side <= 1; side += 2) {
		for (let k = 0; k < perSide; k++) {
			const z = k * spacing + hash2(k, side) * 5;
			const x = side * (course.width / 2 + 2.5 + hash2(k * 3, side) * 3);
			const h = 5 + hash2(k * 7, side) * 4;
			pos.set(x, heightAt(course, x, z) + h / 2, z);
			scale.set(1, h, 1);
			m.compose(pos, quat, scale);
			mesh.setMatrixAt(i++, m);
		}
	}
	return mesh;
}

/**
 * Start/finish gate: two posts and a crossbar; the finish gets a checkered
 * banner.
 *
 * @param {Course} course
 * @param {number} z
 * @param {number} color
 * @param {boolean} [banner]
 * @returns {THREE.Group}
 */
function buildGate(course, z, color, banner) {
	const g = new THREE.Group();
	const mat = new THREE.MeshLambertMaterial({ color });
	const half = course.width / 2 - 1;
	const hL = heightAt(course, -half, z);
	const hR = heightAt(course, half, z);
	const top = Math.max(hL, hR) + 6;
	for (const side of [-1, 1]) {
		const ground = side < 0 ? hL : hR;
		const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, top - ground + 1, 8), mat);
		post.position.set(side * half, (ground + top + 1) / 2, z);
		g.add(post);
	}
	const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, half * 2 + 1, 8), mat);
	bar.rotation.z = Math.PI / 2;
	bar.position.set(0, top + 0.8, z);
	g.add(bar);
	if (banner) {
		const tex = checkerTexture();
		const cloth = new THREE.Mesh(
			new THREE.PlaneGeometry(half * 2, 1.6),
			new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }),
		);
		cloth.position.set(0, top - 0.2, z);
		g.add(cloth);
	}
	return g;
}

/** @returns {THREE.DataTexture} */
function checkerTexture() {
	const w = 16;
	const h = 4;
	const data = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const on = (x + y) % 2 === 0 ? 255 : 20;
			const o = (y * w + x) * 4;
			data[o] = on;
			data[o + 1] = on;
			data[o + 2] = on;
			data[o + 3] = 255;
		}
	}
	const tex = new THREE.DataTexture(data, w, h);
	tex.magFilter = THREE.NearestFilter;
	tex.needsUpdate = true;
	return tex;
}

/**
 * @param {Course} course
 * @param {import('./course.js').Obstacle} o
 * @returns {THREE.Object3D}
 */
function buildObstacle(course, o) {
	const ground = heightAt(course, o.x, o.z);
	if (o.type === 'rock') {
		const rock = new THREE.Mesh(
			new THREE.DodecahedronGeometry(o.r * 1.05),
			new THREE.MeshLambertMaterial({ color: 0x8e8e93 }),
		);
		rock.position.set(o.x, ground + o.h * 0.45, o.z);
		return rock;
	}
	if (o.type === 'log') {
		const log = new THREE.Mesh(
			new THREE.CylinderGeometry(o.r, o.r, o.len ?? o.r * 2, 10),
			new THREE.MeshLambertMaterial({ color: 0x7d5a3a }),
		);
		log.rotation.z = Math.PI / 2;
		log.position.set(o.x, ground + o.r, o.z);
		return log;
	}
	const tree = new THREE.Group();
	const trunk = new THREE.Mesh(
		new THREE.CylinderGeometry(o.r * 0.5, o.r * 0.6, 2, 7),
		new THREE.MeshLambertMaterial({ color: 0x6e4f33 }),
	);
	trunk.position.set(o.x, ground + 1, o.z);
	const crown = new THREE.Mesh(
		new THREE.ConeGeometry(o.r * 2.4, o.h - 1.5, 8),
		new THREE.MeshLambertMaterial({ color: 0x2f7a3c }),
	);
	crown.position.set(o.x, ground + 2 + (o.h - 1.5) / 2, o.z);
	tree.add(trunk, crown);
	return tree;
}

/**
 * Bounce pad: a springy pink mushroom (spec §2).
 *
 * @param {Course} course
 * @param {import('./course.js').Pad} pad
 * @returns {THREE.Group}
 */
function buildPad(course, pad) {
	const g = new THREE.Group();
	const ground = heightAt(course, pad.x, pad.z);
	const stem = new THREE.Mesh(
		new THREE.CylinderGeometry(pad.r * 0.4, pad.r * 0.5, 0.8, 10),
		new THREE.MeshLambertMaterial({ color: 0xf2e6d4 }),
	);
	stem.position.set(pad.x, ground + 0.4, pad.z);
	const cap = new THREE.Mesh(
		new THREE.SphereGeometry(pad.r, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
		new THREE.MeshLambertMaterial({ color: 0xff7eb8 }),
	);
	cap.scale.y = 0.55;
	cap.position.set(pad.x, ground + 0.7, pad.z);
	g.add(stem, cap);
	return g;
}

/**
 * @param {import('./course.js').Tier} tier
 * @returns {THREE.Object3D}
 */
function buildCollectible(tier) {
	/** @type {THREE.Object3D} */
	let mesh;
	if (tier === 'fruit') {
		const colors = [0xe54b4b, 0xf28c28, 0xf7a8b8];
		const color = colors[Math.floor(Math.random() * colors.length)] ?? 0xe54b4b;
		mesh = new THREE.Mesh(
			new THREE.SphereGeometry(0.35, 12, 9),
			new THREE.MeshLambertMaterial({ color }),
		);
	} else if (tier === 'food') {
		const dumpling = new THREE.Mesh(
			new THREE.SphereGeometry(0.42, 12, 9),
			new THREE.MeshLambertMaterial({ color: 0xf7e8c8 }),
		);
		dumpling.scale.y = 0.7;
		mesh = dumpling;
	} else if (tier === 'coin') {
		const coin = new THREE.Mesh(
			new THREE.CylinderGeometry(0.48, 0.48, 0.12, 18),
			new THREE.MeshLambertMaterial({ color: 0xffc93e, emissive: 0x6b4e00 }),
		);
		coin.rotation.x = Math.PI / 2;
		const holder = new THREE.Group();
		holder.add(coin);
		mesh = holder;
	} else {
		const g = new THREE.Group();
		const env = new THREE.Mesh(
			new THREE.BoxGeometry(0.7, 0.95, 0.08),
			new THREE.MeshLambertMaterial({ color: 0xd8262c, emissive: 0x4a0000 }),
		);
		const seal = new THREE.Mesh(
			new THREE.BoxGeometry(0.26, 0.26, 0.1),
			new THREE.MeshLambertMaterial({ color: 0xffc93e, emissive: 0x6b4e00 }),
		);
		g.add(env, seal);
		mesh = g;
	}
	mesh.userData['baseY'] = 0;
	return mesh;
}

/**
 * The panda ball: white body, black ears/eye-patches/limb band. Hierarchy is
 * root (position) → tilt (lateral lean) → squash (scale, stays world-aligned)
 * → spin (rolls with travel).
 *
 * @returns {{ root: THREE.Group, tilt: THREE.Group, squash: THREE.Group, spin: THREE.Group }}
 */
function buildPanda() {
	const root = new THREE.Group();
	const tilt = new THREE.Group();
	const squash = new THREE.Group();
	const spin = new THREE.Group();
	root.add(tilt);
	tilt.add(squash);
	squash.add(spin);

	const white = new THREE.MeshLambertMaterial({ color: 0xf5f2ec });
	const black = new THREE.MeshLambertMaterial({ color: 0x2b2b2e });
	const r = PHYS.pandaRadius;

	const body = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), white);
	spin.add(body);

	// Limb bands — two dark rings hugging the ball either side of the face
	// (arms and legs of the tuck) so the roll spin reads without covering it.
	for (const side of [-1, 1]) {
		const band = new THREE.Mesh(new THREE.TorusGeometry(r * 0.72, r * 0.2, 10, 24), black);
		band.rotation.y = Math.PI / 2;
		band.position.x = side * r * 0.52;
		spin.add(band);
	}

	for (const side of [-1, 1]) {
		const ear = new THREE.Mesh(new THREE.SphereGeometry(r * 0.28, 10, 8), black);
		ear.position.set(side * r * 0.55, r * 0.85, 0);
		spin.add(ear);
		const patch = new THREE.Mesh(new THREE.SphereGeometry(r * 0.17, 8, 6), black);
		patch.position.set(side * r * 0.33, r * 0.25, r * 0.82);
		patch.scale.z = 0.45;
		spin.add(patch);
		const eye = new THREE.Mesh(new THREE.SphereGeometry(r * 0.06, 6, 5), white);
		eye.position.set(side * r * 0.33, r * 0.27, r * 0.95);
		spin.add(eye);
	}
	const nose = new THREE.Mesh(new THREE.SphereGeometry(r * 0.09, 8, 6), black);
	nose.position.set(0, r * 0.02, r * 0.98);
	nose.scale.z = 0.5;
	spin.add(nose);

	return { root, tilt, squash, spin };
}

/**
 * Maximum device-pixel-ratio honoring the perf budget.
 * Exported for tests.
 *
 * @param {number} devicePixelRatio
 * @param {boolean} coarse
 * @returns {number}
 */
export function cappedDpr(devicePixelRatio, coarse) {
	return Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2);
}
