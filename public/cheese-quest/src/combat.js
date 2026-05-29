/**
 * Combat module — melee, damage + invuln, respawn, heart drops.
 * Constants from master spec § Combat / § Damage & Game Feel.
 */

import { triggerDialogue } from './dialogue.js';
import { defeatEnemy, enemyAt, refreshActiveEnemies } from './enemies.js';
import { DIR_VECTOR, doorAt, isWallAt, rockKey } from './world.js';

/** @typedef {import('./world.js').State} State */

export const ATTACK_COOLDOWN_MS = 350;
export const ATTACK_BURST_MS = 200;
export const INVULN_MS = 1000;
export const MAX_HEARTS_CAP = 10;
export const KNOCKBACK_MS = 150;

/**
 * Drain a queued attack. Routes to melee (no rock) or throw (carrying rock).
 * Both share the same 350ms cooldown.
 *
 * @param {State} state
 * @param {import('./input.js').InputController} input
 * @param {number} now
 * @returns {boolean} true if an attack actually fired.
 */
export function tryAttack(state, input, now) {
	if (!input.consumeAttack()) return false;
	const lobster = state.lobster;
	if (now < lobster.attackCooldownUntil) return false;

	lobster.attackCooldownUntil = now + ATTACK_COOLDOWN_MS;
	if (lobster.carryingRock) {
		throwRock(state, now);
	} else {
		meleeAttack(state, now);
	}
	return true;
}

/**
 * @param {State} state
 * @param {number} now
 */
function meleeAttack(state, now) {
	const lobster = state.lobster;
	lobster.attackBurstUntil = now + ATTACK_BURST_MS;
	const v = DIR_VECTOR[lobster.facing];
	const tx = lobster.tileX + v.dx;
	const ty = lobster.tileY + v.dy;
	const enemy = enemyAt(state, tx, ty);
	if (enemy) {
		defeatEnemy(state, enemy, now);
		maybeDropHeart(state, tx, ty);
	}
}

/**
 * Throw the carried rock. Spawns a projectile one tile in front of the
 * lobster (so it doesn't immediately resolve on the lobster's own tile).
 * No 💥 burst — the projectile flies on its own.
 *
 * @param {State} state
 * @param {number} now
 */
function throwRock(state, now) {
	const lobster = state.lobster;
	lobster.carryingRock = false;
	const v = DIR_VECTOR[lobster.facing];
	const spawnX = lobster.tileX + v.dx;
	const spawnY = lobster.tileY + v.dy;
	state.projectiles.push({
		spawnedAt: now,
		spawnX,
		spawnY,
		facing: lobster.facing,
		tilesChecked: -1,
	});
}

/**
 * @param {State} state
 * @param {number} x
 * @param {number} y
 */
export function maybeDropHeart(state, x, y) {
	if (state.rng() < state.heartDropProbability) {
		state.heartDrops.add(heartKey(state.currentRoomId, x, y));
	}
}

/**
 * Pick up a rock at `(x, y)`. No-op if already carrying or no rock there or
 * the rock has already been consumed in this level.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {boolean} true if a pickup happened.
 */
export function pickUpRock(state, x, y) {
	if (state.lobster.carryingRock) return false;
	const room = state.currentRoom;
	const isRock = room.rockTiles.some((r) => r.x === x && r.y === y);
	if (!isRock) return false;
	const key = rockKey(state.currentRoomId, x, y);
	if (state.consumedRocks.has(key)) return false;
	state.consumedRocks.add(key);
	state.lobster.carryingRock = true;
	return true;
}

/**
 * @param {string} roomId
 * @param {number} x
 * @param {number} y
 */
export function heartKey(roomId, x, y) {
	return `${roomId}:${x}:${y}`;
}

/**
 * Apply 1 damage if not currently invulnerable. At 0 hearts, fires the death
 * dialogue (which pauses the game) and defers respawn until the player
 * dismisses — `dialogue.dismissDialogue` calls `state.onRespawn` when
 * `pendingRespawn` is set. If the dialogue can't open (no entry, dialogue
 * disabled by `?dialogue=off`, etc.) we fall back to immediate respawn so
 * the game can't stall in a 0-heart limbo.
 *
 * @param {State} state
 * @param {number} now
 */
export function applyDamage(state, now) {
	const lobster = state.lobster;
	// While the death dialogue is up, the lobster is fully off-limits — no
	// further heart drain, no flash, no knockback. Without this guard, ticking
	// through the invuln window after hearts hit 0 would push them negative.
	if (state.pendingRespawn) return;
	if (now < lobster.invulnUntil) return;
	lobster.hearts -= 1;
	lobster.invulnUntil = now + INVULN_MS;
	lobster.lastHitAt = now;
	if (lobster.hearts <= 0) {
		// Stop any in-flight slide/knockback so the player isn't visibly mid-
		// motion under a paused overlay. Position is reset on actual respawn.
		lobster.sliding = false;
		lobster.continuous = false;
		lobster.knockbackUntil = 0;
		lobster.lastSlideWasKnockback = false;
		const opened = triggerDialogue(state, 'respawn', now);
		if (opened) {
			state.pendingRespawn = true;
		} else {
			respawn(state);
		}
		return;
	}
	applyKnockback(state, now);
}

/**
 * Knock the lobster one tile away from its facing direction (i.e. the
 * direction it was looking when hit — pushing it back the way it came).
 * Skipped if the recoil tile is a wall, a door, off-grid, or occupied by
 * another enemy. Reuses the slide infrastructure for animation; the
 * `lastSlideWasKnockback` flag tells `updateSlide` to skip the usual
 * slide-complete pickups + door handling + chain on this slide.
 *
 * @param {State} state
 * @param {number} now
 */
function applyKnockback(state, now) {
	const lobster = state.lobster;
	const v = DIR_VECTOR[lobster.facing];
	const bx = lobster.tileX - v.dx;
	const by = lobster.tileY - v.dy;
	if (isWallAt(state, bx, by)) return; // out-of-bounds reads as wall
	if (doorAt(state.currentRoom, bx, by)) return; // no knockback through doors
	for (const e of state.activeEnemies) {
		if (e.tileX === bx && e.tileY === by) return; // can't shove through another enemy
	}
	lobster.slideFromX = lobster.tileX;
	lobster.slideFromY = lobster.tileY;
	lobster.tileX = bx;
	lobster.tileY = by;
	lobster.sliding = true;
	lobster.continuous = false;
	lobster.slideStart = now;
	lobster.slideDurationMs = KNOCKBACK_MS;
	lobster.knockbackUntil = now + KNOCKBACK_MS;
	lobster.lastSlideWasKnockback = true;
}

/**
 * Reset the lobster to the level spawn with full hearts. Defeated enemies
 * stay defeated; uncollected heart drops persist.
 *
 * @param {State} state
 */
export function respawn(state) {
	const startRoom = state.level.rooms[state.level.startRoomId];
	if (!startRoom || !startRoom.spawn) return;
	const lobster = state.lobster;
	lobster.hearts = lobster.maxHearts;
	lobster.invulnUntil = 0;
	lobster.attackBurstUntil = 0;
	lobster.attackCooldownUntil = 0;
	lobster.knockbackUntil = 0;
	lobster.lastSlideWasKnockback = false;
	state.currentRoomId = state.level.startRoomId;
	state.currentRoom = startRoom;
	const { x, y } = startRoom.spawn;
	lobster.tileX = x;
	lobster.tileY = y;
	lobster.visualX = x;
	lobster.visualY = y;
	lobster.slideFromX = x;
	lobster.slideFromY = y;
	lobster.sliding = false;
	lobster.continuous = false;
	lobster.justTransitioned = false;
	refreshActiveEnemies(state);
}

/**
 * Pick up a heart drop if one is on `(x, y)` in the current room. Restores 1
 * heart if below pool, otherwise grows pool by 1 (cap 10) and gains 1 heart.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {boolean} true if a pickup was consumed.
 */
export function tryPickupHeart(state, x, y) {
	const key = heartKey(state.currentRoomId, x, y);
	if (!state.heartDrops.has(key)) return false;
	state.heartDrops.delete(key);
	const lobster = state.lobster;
	if (lobster.hearts < lobster.maxHearts) {
		lobster.hearts += 1;
	} else if (lobster.maxHearts < MAX_HEARTS_CAP) {
		lobster.maxHearts += 1;
		lobster.hearts = lobster.maxHearts;
	}
	return true;
}

/**
 * Hook used by enemies.tickEnemies — called when an enemy moves onto the
 * lobster's tile.
 *
 * @param {State} state
 * @param {number} now
 */
export function onLobsterContact(state, now) {
	applyDamage(state, now);
}

/**
 * Called from movement after the lobster lands on a new tile — checks if
 * an enemy is already there.
 *
 * @param {State} state
 * @param {number} now
 */
export function checkLobsterEnemyCollision(state, now) {
	const enemy = enemyAt(state, state.lobster.tileX, state.lobster.tileY);
	if (enemy) applyDamage(state, now);
}
