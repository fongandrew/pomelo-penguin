/**
 * Procedural island generation: island shape (`makePlatform`), difficulty-gated
 * enemy placement (`maybeAddEnemy`), spawning new islands ahead of the camera
 * (`generateAhead`), and culling islands that have fallen behind (`cullPlatforms`).
 * All randomness goes through `state.rng` so generation is deterministic in tests.
 */

import { forwardVel } from './view.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Platform} Platform */
/** @typedef {import('./state.js').Enemy} Enemy */

/**
 * Build one island at `x`. Width: early islands run wide; a growing share become
 * short as `index` climbs (shortChance ramps from ~10% to a 70% cap). Height:
 * fairly level early, then an increasingly wild spread — capped so the tallest
 * top stays clearable with a flap.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} index
 * @returns {Platform}
 */
export function makePlatform(state, x, index) {
	const { view, rng } = state;
	const shortChance = Math.min(0.7, 0.1 + index * 0.005);
	let w;
	if (rng() < shortChance) {
		w = 70 + rng() * 40; // short island (70–110)
	} else {
		w = 140 + rng() * 70; // wide island (140–210)
	}

	const baseTop = view.h * 0.64;
	// Start with a little height spread so even the first islands need a hop or
	// two, then widen it as the game goes on.
	const variation = Math.min(1, 0.2 + index / 80); // 0.2 → 1 by island 64
	const highest = view.h * 0.32; // tallest island top (capped, clearable)
	const lowest = view.h * 0.74; // lowest island top (near water level)
	const minTop = baseTop - (baseTop - highest) * variation;
	const maxTop = baseTop + (lowest - baseTop) * variation;
	const top = minTop + rng() * (maxTop - minTop);
	return { x, top, w, scored: false, index, enemy: null };
}

/**
 * Maybe place an enemy on `platform`, gated by difficulty tier and a per-window
 * spacing cap. `recentEnemies` holds the trailing has-enemy flags so we can
 * enforce "never more than `max` enemies in any `window` consecutive islands".
 * Returns an enemy object, or null for a safe island.
 *
 * Difficulty tiers by island number:
 *   1–10     no enemies
 *   11–20    cats only,    ≤1 enemy   per 2 consecutive islands
 *   21–35    cats + crabs, ≤1 enemy   per 2 consecutive islands
 *   36–60    cats + crabs, ≤2 enemies per 3 consecutive islands
 *   61+      cats + crabs, ≤4 enemies per 5 (forward speed ramps too)
 *
 * @param {State} state
 * @param {Platform} platform
 * @param {boolean[]} recentEnemies
 * @returns {Enemy | null}
 */
export function maybeAddEnemy(state, platform, recentEnemies) {
	const { rng } = state;
	const idx = platform.index;
	/** @type {{ types: ('cat' | 'crab')[], window: number, max: number, p: number }} */
	let tier;
	if (idx <= 10) return null;
	else if (idx <= 20) tier = { types: ['cat'], window: 2, max: 1, p: 0.5 };
	else if (idx <= 35) tier = { types: ['cat', 'crab'], window: 2, max: 1, p: 0.55 };
	else if (idx <= 60) tier = { types: ['cat', 'crab'], window: 3, max: 2, p: 0.65 };
	else tier = { types: ['cat', 'crab'], window: 5, max: 4, p: 0.8 };

	// Spacing cap: count enemies among the last (window - 1) islands; if that
	// already meets the cap, this island must stay safe.
	const recentCount = recentEnemies.slice(-(tier.window - 1)).filter(Boolean).length;
	if (recentCount >= tier.max) return null;
	if (rng() > tier.p) return null;

	const type = /** @type {'cat' | 'crab'} */ (tier.types[Math.floor(rng() * tier.types.length)]);
	// Place the enemy along the platform, leaving room for the chick to land.
	const margin = Math.min(40, platform.w * 0.3);
	const span = Math.max(0, platform.w - margin * 2);
	const enemyX = platform.x + margin + rng() * span;
	if (type === 'crab') {
		// Crab walks left-right along the platform.
		return {
			type,
			x: enemyX,
			y: platform.top,
			w: 32,
			h: 22,
			vx: (rng() < 0.5 ? -1 : 1) * 40,
			minX: platform.x + 8,
			maxX: platform.x + platform.w - 8,
			anim: 0,
		};
	}
	// Cat sits/stalks — sways but stays put-ish.
	return {
		type,
		x: enemyX,
		y: platform.top,
		w: 38,
		h: 28,
		vx: 0,
		minX: platform.x + 8,
		maxX: platform.x + platform.w - 8,
		anim: 0,
		tailWag: 0,
	};
}

/**
 * Spawn new islands until coverage extends ~400px past the right screen edge.
 * Gap difficulty increases slowly with score.
 *
 * @param {State} state
 */
export function generateAhead(state) {
	while (state.nextPlatformX < state.cameraX + state.view.w + 400) {
		const baseGap = 15;
		const gap = baseGap + Math.min(45, state.score * 0.7) + state.rng() * 25;
		const p = makePlatform(state, state.nextPlatformX + gap, state.nextPlatformIndex++);
		p.enemy = maybeAddEnemy(state, p, state.recentEnemyFlags);
		state.recentEnemyFlags.push(!!p.enemy);
		if (state.recentEnemyFlags.length > 5) state.recentEnemyFlags.shift();
		state.platforms.push(p);
		state.nextPlatformX = p.x + p.w;
	}
}

/**
 * Cull old islands — but never drop the last safe island or anything ahead of
 * it, so a respawn (which snaps the camera back to that island) lands among its
 * real neighbours. Behind that, keep a speed-scaled tail since faster runs
 * overshoot farther before falling in.
 *
 * @param {State} state
 */
export function cullPlatforms(state) {
	const safeX = state.chick.lastSafePlatform ? state.chick.lastSafePlatform.x : 0;
	const cullMargin = state.view.w + forwardVel(state) * 4;
	state.platforms = state.platforms.filter(
		(p) => p.x >= safeX || p.x + p.w > state.cameraX - cullMargin,
	);
}
