import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
	applyDamage,
	ATTACK_BURST_MS,
	ATTACK_COOLDOWN_MS,
	checkLobsterEnemyCollision,
	heartKey,
	INVULN_MS,
	MAX_HEARTS_CAP,
	respawn,
	tryAttack,
	tryPickupHeart,
} from '../../public/cheese-quest/src/combat.js';
import { dismissDialogue, parseDialogue } from '../../public/cheese-quest/src/dialogue.js';
import { refreshActiveEnemies } from '../../public/cheese-quest/src/enemies.js';
import { createInputController } from '../../public/cheese-quest/src/input.js';
import { parseLevel } from '../../public/cheese-quest/src/level.js';
import { createInitialState } from '../../public/cheese-quest/src/world.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Stable test fixture — see tests/fixtures/level1-simple.txt.
const level1Text = readFileSync(
	path.join(__dirname, '..', 'fixtures', 'level1-simple.txt'),
	'utf8',
);

function bootLevel1() {
	const level = parseLevel(level1Text, 1);
	const state = createInitialState(level);
	refreshActiveEnemies(state);
	const input = createInputController(state);
	return { state, input };
}

describe('combat — melee', () => {
	it('attack hits the tile in front of facing direction; burst window opens', () => {
		const { state, input } = bootLevel1();
		// Place lobster facing right, with a jellyfish at (4, 7) to (4, 7)... start has j at (4, 7).
		// Move lobster to (3, 7), face right.
		state.lobster.tileX = 3;
		state.lobster.tileY = 7;
		state.lobster.facing = 'right';
		input.pressAttack();

		const before = state.activeEnemies.length;
		expect(tryAttack(state, input, 1000)).toBe(true);
		expect(state.activeEnemies.length).toBe(before - 1); // jellyfish defeated
		expect(state.defeatedEnemies.size).toBe(1);
		expect(state.lobster.attackBurstUntil).toBe(1000 + ATTACK_BURST_MS);
		expect(state.lobster.attackCooldownUntil).toBe(1000 + ATTACK_COOLDOWN_MS);
	});

	it('attacking a wall is a no-op for enemies but still costs cooldown', () => {
		const { state, input } = bootLevel1();
		state.lobster.tileX = 1;
		state.lobster.tileY = 1;
		state.lobster.facing = 'left'; // wall at (0, 1)
		input.pressAttack();
		const enemiesBefore = state.activeEnemies.length;
		expect(tryAttack(state, input, 1000)).toBe(true);
		expect(state.activeEnemies.length).toBe(enemiesBefore);
		expect(state.lobster.attackCooldownUntil).toBe(1000 + ATTACK_COOLDOWN_MS);
	});

	it('cooldown blocks a second attack within the window', () => {
		const { state, input } = bootLevel1();
		input.pressAttack();
		expect(tryAttack(state, input, 1000)).toBe(true);
		input.pressAttack();
		expect(tryAttack(state, input, 1000 + 100)).toBe(false); // 100ms < 350
		input.pressAttack();
		expect(tryAttack(state, input, 1000 + ATTACK_COOLDOWN_MS)).toBe(true);
	});

	it('no-op when no attack queued', () => {
		const { state, input } = bootLevel1();
		expect(tryAttack(state, input, 1000)).toBe(false);
	});
});

describe('combat — heart drops', () => {
	it('drops a heart when rng < probability', () => {
		const { state, input } = bootLevel1();
		state.rng = () => 0.1; // < 0.25
		state.lobster.tileX = 3;
		state.lobster.tileY = 7;
		state.lobster.facing = 'right';
		input.pressAttack();
		tryAttack(state, input, 1000);
		expect(state.heartDrops.has(heartKey('SS', 4, 7))).toBe(true);
	});

	it('does not drop when rng >= probability', () => {
		const { state, input } = bootLevel1();
		state.rng = () => 0.9;
		state.lobster.tileX = 3;
		state.lobster.tileY = 7;
		state.lobster.facing = 'right';
		input.pressAttack();
		tryAttack(state, input, 1000);
		expect(state.heartDrops.size).toBe(0);
	});
});

describe('combat — heart pickup', () => {
	it('restores 1 heart when below pool', () => {
		const { state } = bootLevel1();
		state.lobster.maxHearts = 3;
		state.lobster.hearts = 2;
		state.heartDrops.add(heartKey('SS', 5, 5));
		expect(tryPickupHeart(state, 5, 5)).toBe(true);
		expect(state.lobster.hearts).toBe(3);
		expect(state.lobster.maxHearts).toBe(3); // pool unchanged
	});

	it('grows pool by 1 (and current with it) when already full and pool < cap', () => {
		const { state } = bootLevel1();
		state.lobster.maxHearts = 3;
		state.lobster.hearts = 3;
		state.heartDrops.add(heartKey('SS', 5, 5));
		expect(tryPickupHeart(state, 5, 5)).toBe(true);
		expect(state.lobster.maxHearts).toBe(4);
		expect(state.lobster.hearts).toBe(4);
	});

	it('does nothing when at cap', () => {
		const { state } = bootLevel1();
		state.lobster.maxHearts = MAX_HEARTS_CAP;
		state.lobster.hearts = MAX_HEARTS_CAP;
		state.heartDrops.add(heartKey('SS', 5, 5));
		// Pickup is consumed but values stay capped.
		expect(tryPickupHeart(state, 5, 5)).toBe(true);
		expect(state.lobster.maxHearts).toBe(MAX_HEARTS_CAP);
		expect(state.lobster.hearts).toBe(MAX_HEARTS_CAP);
		expect(state.heartDrops.size).toBe(0);
	});

	it('returns false on a tile with no drop', () => {
		const { state } = bootLevel1();
		expect(tryPickupHeart(state, 5, 5)).toBe(false);
	});
});

describe('combat — damage & invuln', () => {
	it('decrements hearts and starts invuln window', () => {
		const { state } = bootLevel1();
		state.lobster.hearts = 3;
		applyDamage(state, 1000);
		expect(state.lobster.hearts).toBe(2);
		expect(state.lobster.invulnUntil).toBe(1000 + INVULN_MS);
	});

	it('does not double-decrement during invuln window', () => {
		const { state } = bootLevel1();
		state.lobster.hearts = 3;
		applyDamage(state, 1000); // hearts: 2, invuln until 2000
		applyDamage(state, 1500); // within invuln → no-op
		expect(state.lobster.hearts).toBe(2);
	});

	it('zero hearts without a death dialogue falls back to immediate respawn', () => {
		// No dialogueDb entry for 'respawn' → triggerDialogue returns false →
		// applyDamage falls through to direct respawn so the game can't stall.
		const { state } = bootLevel1();
		state.lobster.hearts = 1;
		state.lobster.maxHearts = 3;
		state.currentRoomId = 'GG';
		const garden = state.level.rooms['GG'];
		if (!garden) throw new Error('no GG');
		state.currentRoom = garden;
		state.lobster.tileX = 5;
		state.lobster.tileY = 5;
		applyDamage(state, 1000);
		expect(state.pendingRespawn).toBe(false);
		expect(state.lobster.hearts).toBe(3); // refilled
		expect(state.currentRoomId).toBe('SS');
		expect(state.lobster.tileX).toBe(1);
		expect(state.lobster.tileY).toBe(1);
	});

	it('zero hearts opens the respawn dialogue and defers the actual respawn', () => {
		const { state } = bootLevel1();
		state.dialogueDb = parseDialogue('[respawn]\n> bousey\nGet back up!');
		state.onRespawn = () => respawn(state);
		state.lobster.hearts = 1;
		state.lobster.maxHearts = 3;
		state.currentRoomId = 'GG';
		const garden = state.level.rooms['GG'];
		if (!garden) throw new Error('no GG');
		state.currentRoom = garden;
		state.lobster.tileX = 5;
		state.lobster.tileY = 5;

		applyDamage(state, 1000);
		// Hearts are 0, dialogue is up, but we have NOT respawned yet.
		expect(state.lobster.hearts).toBe(0);
		expect(state.dialogue.active).toBe(true);
		expect(state.pendingRespawn).toBe(true);
		expect(state.currentRoomId).toBe('GG'); // not yet at spawn
		expect(state.paused).toBe(true);

		// Re-entering applyDamage while pendingRespawn doesn't keep draining hearts.
		applyDamage(state, 2000);
		expect(state.lobster.hearts).toBe(0);

		// Dismissing the dialogue triggers the actual respawn.
		dismissDialogue(state, 3000);
		expect(state.pendingRespawn).toBe(false);
		expect(state.lobster.hearts).toBe(3);
		expect(state.currentRoomId).toBe('SS');
		expect(state.lobster.tileX).toBe(1);
		expect(state.lobster.tileY).toBe(1);
	});

	it('respawn does not revive defeated enemies', () => {
		const { state, input } = bootLevel1();
		state.lobster.tileX = 3;
		state.lobster.tileY = 7;
		state.lobster.facing = 'right';
		input.pressAttack();
		tryAttack(state, input, 1000);
		expect(state.defeatedEnemies.size).toBe(1);
		respawn(state);
		expect(state.defeatedEnemies.size).toBe(1); // still defeated
		// Active enemies in start no longer include the killed jellyfish.
		expect(state.activeEnemies.find((e) => e.tileX === 4 && e.tileY === 7)).toBeUndefined();
	});
});

describe('checkLobsterEnemyCollision', () => {
	it('takes damage when lobster shares an enemy tile', () => {
		const { state } = bootLevel1();
		state.lobster.hearts = 3;
		// start has jellyfish at (4, 7).
		state.lobster.tileX = 4;
		state.lobster.tileY = 7;
		checkLobsterEnemyCollision(state, 1000);
		expect(state.lobster.hearts).toBe(2);
	});
});
