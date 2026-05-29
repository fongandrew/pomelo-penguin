/**
 * Projectiles module — thrown-rock physics.
 *
 * Speed: ~1 tile per 80ms (master spec). Each frame, advance any projectiles
 * whose elapsed time has crossed a new tile boundary, checking each newly-
 * crossed tile for wall/enemy collisions. Visual position interpolates
 * smoothly between tiles for rendering.
 *
 * Per master spec § Combat → Ranged: in-flight projectiles are cleared on
 * room transitions (handled by world.enterRoom).
 */

import { defeatEnemy, enemyAt } from './enemies.js';
import { DIR_VECTOR, isWallAt } from './world.js';

/** @typedef {import('./world.js').State} State */
/** @typedef {import('./world.js').Projectile} Projectile */

export const PROJECTILE_TILE_MS = 80;

/**
 * Tick projectiles forward. Called every frame from main.js's drawFrame.
 * Mutates state.projectiles in place: advances `tilesChecked`, removes
 * projectiles that hit walls or enemies. May call `onKill` for tests / drop
 * logic from combat.js.
 *
 * @param {State} state
 * @param {number} now
 * @param {(state: State, tile: { x: number, y: number }) => void} onKill
 *   Called once per projectile-vs-enemy kill, with the kill tile.
 */
export function tickProjectiles(state, now, onKill) {
	if (state.projectiles.length === 0) return;
	/** @type {Projectile[]} */
	const survivors = [];
	for (const p of state.projectiles) {
		const result = advanceOne(state, p, now, onKill);
		if (result === 'flying') survivors.push(p);
	}
	state.projectiles = survivors;
}

/**
 * @param {State} state
 * @param {Projectile} p
 * @param {number} now
 * @param {(state: State, tile: { x: number, y: number }) => void} onKill
 * @returns {'flying' | 'wall' | 'enemy'}
 */
function advanceOne(state, p, now, onKill) {
	const targetTile = Math.floor((now - p.spawnedAt) / PROJECTILE_TILE_MS);
	const v = DIR_VECTOR[p.facing];
	while (p.tilesChecked < targetTile) {
		p.tilesChecked += 1;
		const tx = p.spawnX + v.dx * p.tilesChecked;
		const ty = p.spawnY + v.dy * p.tilesChecked;
		if (isWallAt(state, tx, ty)) return 'wall';
		const enemy = enemyAt(state, tx, ty);
		if (enemy) {
			defeatEnemy(state, enemy, now);
			onKill(state, { x: tx, y: ty });
			return 'enemy';
		}
	}
	return 'flying';
}

/**
 * Post-pass after enemy movement: catches the case where an enemy walked onto
 * a projectile's current tile this tick. `tickProjectiles` already ran (before
 * enemies moved) and saw the tile empty, then the enemy stepped in. Without
 * this pass the next `tickProjectiles` advances past — `tilesChecked` already
 * counted the now-occupied tile — and the projectile sails through.
 *
 * Mirrors the lobster swap-pass-through fix in `tickEnemies`.
 *
 * @param {State} state
 * @param {number} now
 * @param {(state: State, tile: { x: number, y: number }) => void} onKill
 */
export function resolveProjectileHits(state, now, onKill) {
	if (state.projectiles.length === 0) return;
	/** @type {Projectile[]} */
	const survivors = [];
	for (const p of state.projectiles) {
		const v = DIR_VECTOR[p.facing];
		const px = p.spawnX + v.dx * p.tilesChecked;
		const py = p.spawnY + v.dy * p.tilesChecked;
		const enemy = enemyAt(state, px, py);
		if (enemy) {
			defeatEnemy(state, enemy, now);
			onKill(state, { x: px, y: py });
			continue;
		}
		survivors.push(p);
	}
	state.projectiles = survivors;
}

/**
 * Visual tile position for a projectile (fractional).
 *
 * @param {Projectile} p
 * @param {number} now
 * @returns {{ x: number, y: number }}
 */
export function projectileVisualTile(p, now) {
	const v = DIR_VECTOR[p.facing];
	const t = Math.max(0, (now - p.spawnedAt) / PROJECTILE_TILE_MS);
	return {
		x: p.spawnX + v.dx * t,
		y: p.spawnY + v.dy * t,
	};
}
