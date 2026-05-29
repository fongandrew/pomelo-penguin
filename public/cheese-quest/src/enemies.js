/**
 * Enemies module — patrol AI and per-room enemy lifecycle.
 *
 * Phase 6: jellyfish (cadence 3, h or v patrol, reverses on wall).
 * Sharks (cadence 2) and octopuses (cadence 3, ink) plumb through with the same
 * back-and-forth model; their special behavior arrives in Phase 7 / 8.
 *
 * Patrol direction is encoded explicitly per anchor (POC pattern), defaulting
 * to right. The wall-reverse rule corrects bad defaults within a tick or two.
 */

import { cheeseKey, defeatedEnemyKey, doorAt, inkKey, isWallAt, rockKey } from './world.js';

/** @typedef {import('./world.js').State} State */
/** @typedef {import('./world.js').Enemy} Enemy */
/** @typedef {import('./world.js').PatrolType} PatrolType */

/** @param {PatrolType} type */
function cadenceFor(type) {
	if (type === 'shark') return 2; // 50% faster than jellyfish / octopus
	return 3; // jellyfish, octopus
}

/**
 * Pick an initial patrol axis based on which corridor at the anchor has more
 * room to walk. Reach is the count of consecutive non-wall, non-door tiles
 * extending out from the anchor in each direction; we sum the two opposing
 * directions per axis and pick whichever total is greater. This keeps
 * patrols meaningfully patrolling instead of pinging back and forth in a
 * 1-tile alcove because parity happened to land them on the short axis.
 *
 * Ties fall back to parity (even idx → horizontal, odd → vertical) so a
 * room full of square-cornered patrols still gets a mix of H/V motion. If
 * both axes are zero-reach (boxed in), the patrol sits still until the
 * runtime wall-reverse rule kicks in once a tile opens up.
 *
 * @param {State} state
 * @param {{ x: number, y: number }} anchor
 * @param {number} idx
 */
function pickInitialDirection(state, anchor, idx) {
	const room = state.currentRoom;
	const horizontal =
		reachAlong(state, room, anchor, 1, 0) + reachAlong(state, room, anchor, -1, 0);
	const vertical = reachAlong(state, room, anchor, 0, 1) + reachAlong(state, room, anchor, 0, -1);
	let dx;
	let dy;
	if (horizontal > vertical) {
		dx = 1;
		dy = 0;
	} else if (vertical > horizontal) {
		dx = 0;
		dy = 1;
	} else {
		dx = idx % 2 === 0 ? 1 : 0;
		dy = idx % 2 === 0 ? 0 : 1;
	}
	return /** @type {{ dirDx: -1 | 0 | 1, dirDy: -1 | 0 | 1 }} */ ({ dirDx: dx, dirDy: dy });
}

/**
 * Count consecutive walkable tiles extending from `anchor` in `(dx, dy)`,
 * stopping at the first wall or door. Doors count as blockers because a
 * patrol stepping onto one would either get bounced (master spec § Patrol
 * AI) or transition rooms — neither is a useful patrol path.
 *
 * @param {State} state
 * @param {import('./world.js').ParsedRoom} room
 * @param {{ x: number, y: number }} anchor
 * @param {-1 | 0 | 1} dx
 * @param {-1 | 0 | 1} dy
 */
function reachAlong(state, room, anchor, dx, dy) {
	let n = 0;
	let x = anchor.x + dx;
	let y = anchor.y + dy;
	while (!isWallAt(state, x, y) && !doorAt(room, x, y)) {
		n += 1;
		x += dx;
		y += dy;
	}
	return n;
}

/**
 * Build `state.activeEnemies` from the current room's patrols, skipping any
 * already in `state.defeatedEnemies`. Called on initial boot, after a room
 * transition, and after a level transition.
 *
 * @param {State} state
 */
export function refreshActiveEnemies(state) {
	/** @type {Enemy[]} */
	const enemies = [];
	const room = state.currentRoom;
	for (let i = 0; i < room.patrols.length; i++) {
		const p = room.patrols[i];
		if (!p) continue;
		const key = defeatedEnemyKey(state.currentRoomId, i);
		if (state.defeatedEnemies.has(key)) continue;
		const { dirDx, dirDy } = pickInitialDirection(state, p, i);
		enemies.push({
			type: p.type,
			patrolIdx: i,
			tileX: p.x,
			tileY: p.y,
			visualX: p.x,
			visualY: p.y,
			fromX: p.x,
			fromY: p.y,
			moveStart: 0,
			dirDx,
			dirDy,
			cadence: cadenceFor(p.type),
		});
	}
	state.activeEnemies = enemies;
}

/**
 * Tiles an enemy refuses to step on at runtime: walls, doors, uncollected
 * cheese, unconsumed rocks, the finish flag, heart drops, and other live
 * enemies. Lobster is NOT blocked — that's the damage path.
 *
 * Master spec § Patrol AI calls this out for level-load validation; we extend
 * to runtime so patrols don't wander onto the player's pickups or each other.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @param {Enemy} self  The enemy attempting the move (excluded from the enemy-overlap check).
 * @returns {boolean}
 */
function isBlockedForPatrol(state, x, y, self) {
	if (isWallAt(state, x, y)) return true;

	const room = state.currentRoom;
	if (doorAt(room, x, y)) return true;
	if (room.finish && room.finish.x === x && room.finish.y === y) return true;

	for (const c of room.cheeseTiles) {
		if (c.x === x && c.y === y) {
			if (!state.collectedCheese.has(cheeseKey(state.currentRoomId, x, y))) return true;
			break;
		}
	}
	for (const r of room.rockTiles) {
		if (r.x === x && r.y === y) {
			if (!state.consumedRocks.has(rockKey(state.currentRoomId, x, y))) return true;
			break;
		}
	}
	if (state.heartDrops.has(`${state.currentRoomId}:${x}:${y}`)) return true;

	for (const other of state.activeEnemies) {
		if (other === self) continue;
		if (other.tileX === x && other.tileY === y) return true;
	}
	return false;
}

/**
 * Advance one tile in the enemy's facing direction, reversing once if blocked.
 *
 * @param {State} state
 * @param {Enemy} enemy
 * @param {number} now
 */
function moveEnemy(state, enemy, now) {
	enemy.fromX = enemy.tileX;
	enemy.fromY = enemy.tileY;
	enemy.moveStart = now;

	const fx = enemy.tileX + enemy.dirDx;
	const fy = enemy.tileY + enemy.dirDy;
	if (!isBlockedForPatrol(state, fx, fy, enemy)) {
		enemy.tileX = fx;
		enemy.tileY = fy;
		return;
	}
	// Reverse and try once more.
	enemy.dirDx = /** @type {-1 | 0 | 1} */ (-enemy.dirDx);
	enemy.dirDy = /** @type {-1 | 0 | 1} */ (-enemy.dirDy);
	const bx = enemy.tileX + enemy.dirDx;
	const by = enemy.tileY + enemy.dirDy;
	if (!isBlockedForPatrol(state, bx, by, enemy)) {
		enemy.tileX = bx;
		enemy.tileY = by;
	}
	// else: boxed in both ways, sit still this tick
}

/**
 * @typedef {object} EnemyTickHooks
 * @property {(state: State, now: number) => void} onLobsterContact  Damage hook from combat.js.
 */

/**
 * Move enemies according to per-type cadence. After each move, if the enemy
 * shares the lobster's tile, fire `onLobsterContact` so combat.js can apply
 * damage.
 *
 * @param {State} state
 * @param {number} now
 * @param {EnemyTickHooks} hooks
 */
export function tickEnemies(state, now, hooks) {
	const lobster = state.lobster;
	for (const enemy of state.activeEnemies) {
		if (state.tickCount % enemy.cadence !== 0) continue;
		const beforeX = enemy.tileX;
		const beforeY = enemy.tileY;
		moveEnemy(state, enemy, now);

		// Standard collision: enemy ended this tick on the lobster's tile.
		if (enemy.tileX === lobster.tileX && enemy.tileY === lobster.tileY) {
			hooks.onLobsterContact(state, now);
			continue;
		}
		// Swap-pass-through: lobster started a slide earlier this tick from
		// (slideFromX, slideFromY) → (tileX, tileY); the enemy started on the
		// lobster's destination and ended on its origin. They crossed the same
		// edge in opposite directions and would otherwise miss each other (post-
		// move tiles are now distinct). Mirror of the projectile fix in main.js.
		if (
			lobster.sliding &&
			beforeX === lobster.tileX &&
			beforeY === lobster.tileY &&
			enemy.tileX === lobster.slideFromX &&
			enemy.tileY === lobster.slideFromY
		) {
			hooks.onLobsterContact(state, now);
		}
	}
}

/**
 * Advance visual position for each active enemy. Called every frame.
 *
 * @param {State} state
 * @param {number} now
 */
export function updateEnemyVisuals(state, now) {
	pruneDyingEnemies(state, now);
	for (const enemy of state.activeEnemies) {
		if (enemy.moveStart === 0) {
			enemy.visualX = enemy.tileX;
			enemy.visualY = enemy.tileY;
			continue;
		}
		const dur = state.tickMs * enemy.cadence;
		const t = Math.min(1, (now - enemy.moveStart) / dur);
		const eased = 1 - (1 - t) * (1 - t); // ease-out so each move arrives crisply
		enemy.visualX = enemy.fromX + (enemy.tileX - enemy.fromX) * eased;
		enemy.visualY = enemy.fromY + (enemy.tileY - enemy.fromY) * eased;
	}
}

/**
 * Per master spec § Ink: each octopus within `inkTriggerChebyshev` tiles of
 * the lobster emits a cluster of opaque ink for `inkDurationMs`. Re-triggering
 * within the window refreshes the expiry — ink does not stack.
 *
 * Should be called every tick (after enemy movement so the trigger checks the
 * up-to-date octopus position).
 *
 * @param {State} state
 * @param {number} now
 */
export function tickInk(state, now) {
	// Prune expired entries.
	for (const [key, expiresAt] of state.inkTiles) {
		if (expiresAt <= now) state.inkTiles.delete(key);
	}

	// Emit fresh ink from any octopus close enough to the lobster.
	const room = state.currentRoom;
	const lobster = state.lobster;
	const expiresAt = now + state.inkDurationMs;
	for (const enemy of state.activeEnemies) {
		if (enemy.type !== 'octopus') continue;
		const cheb = Math.max(
			Math.abs(enemy.tileX - lobster.tileX),
			Math.abs(enemy.tileY - lobster.tileY),
		);
		if (cheb > state.inkTriggerChebyshev) continue;

		const r = state.inkRadius;
		for (let dy = -r; dy <= r; dy++) {
			for (let dx = -r; dx <= r; dx++) {
				const x = enemy.tileX + dx;
				const y = enemy.tileY + dy;
				if (x < 0 || y < 0 || x >= room.w || y >= room.h) continue;
				state.inkTiles.set(inkKey(state.currentRoomId, x, y), expiresAt);
			}
		}
	}
}

/**
 * Find an active enemy on the given tile, or null.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {Enemy | null}
 */
export function enemyAt(state, x, y) {
	for (const e of state.activeEnemies) {
		if (e.tileX === x && e.tileY === y) return e;
	}
	return null;
}

/**
 * Remove an enemy from the active list, mark it defeated for the level (so it
 * stays defeated across room re-entries), and stash a `DyingEnemy` for the
 * render layer to animate as a Mario-style bounce + fall-off.
 *
 * @param {State} state
 * @param {Enemy} enemy
 * @param {number} [now]  performance.now(); defaults to current time. Used as the death-animation start.
 */
export function defeatEnemy(state, enemy, now = performance.now()) {
	const key = defeatedEnemyKey(state.currentRoomId, enemy.patrolIdx);
	state.defeatedEnemies.add(key);
	state.activeEnemies = state.activeEnemies.filter((e) => e !== enemy);
	state.dyingEnemies.push({
		type: enemy.type,
		tileX: enemy.tileX,
		tileY: enemy.tileY,
		killedAt: now,
	});
}

/**
 * Drop dying-enemy entries whose animation has fully played out. Called every
 * frame from `updateEnemyVisuals`.
 *
 * @param {State} state
 * @param {number} now
 */
export function pruneDyingEnemies(state, now) {
	if (state.dyingEnemies.length === 0) return;
	state.dyingEnemies = state.dyingEnemies.filter((d) => now - d.killedAt < state.dyingDurationMs);
}
