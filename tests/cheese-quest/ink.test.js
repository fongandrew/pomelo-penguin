import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { applyDamage } from '../../public/cheese-quest/src/combat.js';
import {
	defeatEnemy,
	enemyAt,
	refreshActiveEnemies,
	tickInk,
} from '../../public/cheese-quest/src/enemies.js';
import { parseLevel } from '../../public/cheese-quest/src/level.js';
import { tickProjectiles } from '../../public/cheese-quest/src/projectiles.js';
import { createInitialState, inkKey } from '../../public/cheese-quest/src/world.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const level3Text = readFileSync(
	path.join(__dirname, '..', '..', 'public', 'cheese-quest', 'levels', 'level3.txt'),
	'utf8',
);

function bootLevel3() {
	const level = parseLevel(level3Text, 3);
	const state = createInitialState(level);
	refreshActiveEnemies(state);
	return state;
}

describe('ink — emission', () => {
	it('emits a 3×3 cluster around an octopus when lobster is within Chebyshev 2', () => {
		const state = bootLevel3();
		// Synthesize: place an octopus at (5, 5), lobster at (5, 5) too — distance 0.
		state.activeEnemies = [
			{
				type: 'octopus',
				patrolIdx: 0,
				tileX: 5,
				tileY: 5,
				visualX: 5,
				visualY: 5,
				fromX: 5,
				fromY: 5,
				moveStart: 0,
				dirDx: 1,
				dirDy: 0,
				cadence: 3,
			},
		];
		state.lobster.tileX = 5;
		state.lobster.tileY = 5;

		tickInk(state, 1000);

		// 3×3 cluster centered at (5, 5) → 9 tiles (4..6, 4..6).
		expect(state.inkTiles.size).toBe(9);
		expect(state.inkTiles.has(inkKey(state.currentRoomId, 4, 4))).toBe(true);
		expect(state.inkTiles.has(inkKey(state.currentRoomId, 6, 6))).toBe(true);
		// All entries should expire at now + duration.
		for (const expiresAt of state.inkTiles.values()) {
			expect(expiresAt).toBe(1000 + state.inkDurationMs);
		}
	});

	it('does not emit when lobster is outside Chebyshev range', () => {
		const state = bootLevel3();
		state.activeEnemies = [
			{
				type: 'octopus',
				patrolIdx: 0,
				tileX: 1,
				tileY: 1,
				visualX: 1,
				visualY: 1,
				fromX: 1,
				fromY: 1,
				moveStart: 0,
				dirDx: 1,
				dirDy: 0,
				cadence: 3,
			},
		];
		state.lobster.tileX = 8;
		state.lobster.tileY = 8;

		tickInk(state, 1000);
		expect(state.inkTiles.size).toBe(0);
	});

	it('does not emit when the only enemy is not an octopus', () => {
		const state = bootLevel3();
		state.activeEnemies = [
			{
				type: 'shark',
				patrolIdx: 0,
				tileX: 5,
				tileY: 5,
				visualX: 5,
				visualY: 5,
				fromX: 5,
				fromY: 5,
				moveStart: 0,
				dirDx: 1,
				dirDy: 0,
				cadence: 2,
			},
		];
		state.lobster.tileX = 5;
		state.lobster.tileY = 5;
		tickInk(state, 1000);
		expect(state.inkTiles.size).toBe(0);
	});

	it('clips the ink cluster at the room edge', () => {
		const state = bootLevel3();
		state.activeEnemies = [
			{
				type: 'octopus',
				patrolIdx: 0,
				tileX: 0,
				tileY: 0,
				visualX: 0,
				visualY: 0,
				fromX: 0,
				fromY: 0,
				moveStart: 0,
				dirDx: 1,
				dirDy: 0,
				cadence: 3,
			},
		];
		state.lobster.tileX = 1;
		state.lobster.tileY = 1;
		tickInk(state, 1000);
		// Of a 3×3 around (0,0), only (0,0), (1,0), (0,1), (1,1) are in-bounds.
		expect(state.inkTiles.size).toBe(4);
	});
});

describe('ink — refresh and expire', () => {
	/** @param {ReturnType<typeof bootLevel3>} state */
	function withOctopus(state) {
		state.activeEnemies = [
			{
				type: 'octopus',
				patrolIdx: 0,
				tileX: 5,
				tileY: 5,
				visualX: 5,
				visualY: 5,
				fromX: 5,
				fromY: 5,
				moveStart: 0,
				dirDx: 1,
				dirDy: 0,
				cadence: 3,
			},
		];
		state.lobster.tileX = 5;
		state.lobster.tileY = 5;
	}

	it('refresh: re-triggering within the window resets expiry, does not stack', () => {
		const state = bootLevel3();
		withOctopus(state);

		tickInk(state, 1000);
		const sizeAfterFirst = state.inkTiles.size;
		const firstExpiry = state.inkTiles.get(inkKey(state.currentRoomId, 5, 5)) ?? 0;

		// 1 second later, still within the 3-second window.
		tickInk(state, 2000);
		expect(state.inkTiles.size).toBe(sizeAfterFirst); // no growth
		const refreshedExpiry = state.inkTiles.get(inkKey(state.currentRoomId, 5, 5)) ?? 0;
		expect(refreshedExpiry).toBe(2000 + state.inkDurationMs);
		expect(refreshedExpiry).toBeGreaterThan(firstExpiry);
	});

	it('expires after duration when no longer triggered', () => {
		const state = bootLevel3();
		withOctopus(state);

		tickInk(state, 1000);
		expect(state.inkTiles.size).toBeGreaterThan(0);

		// Move lobster out of range and tick past the duration.
		state.lobster.tileX = 0;
		state.lobster.tileY = 0;
		tickInk(state, 1000 + state.inkDurationMs + 1);
		expect(state.inkTiles.size).toBe(0);
	});
});

describe('ink — damage and ranged kill through ink', () => {
	it('octopus still damages the lobster on contact while inked', () => {
		const state = bootLevel3();
		state.activeEnemies = [
			{
				type: 'octopus',
				patrolIdx: 0,
				tileX: 5,
				tileY: 5,
				visualX: 5,
				visualY: 5,
				fromX: 5,
				fromY: 5,
				moveStart: 0,
				dirDx: 1,
				dirDy: 0,
				cadence: 3,
			},
		];
		state.lobster.tileX = 5;
		state.lobster.tileY = 5;
		state.lobster.hearts = 3;

		tickInk(state, 1000);
		expect(state.inkTiles.has(inkKey(state.currentRoomId, 5, 5))).toBe(true);

		// Apply damage as if the octopus moved onto the lobster's tile.
		applyDamage(state, 1000);
		expect(state.lobster.hearts).toBe(2);
	});

	it('thrown rock kills a hidden octopus by tile coords (ink does not block projectile resolution)', () => {
		const state = bootLevel3();
		state.activeEnemies = [
			{
				type: 'octopus',
				patrolIdx: 0,
				tileX: 5,
				tileY: 1,
				visualX: 5,
				visualY: 1,
				fromX: 5,
				fromY: 1,
				moveStart: 0,
				dirDx: 1,
				dirDy: 0,
				cadence: 3,
			},
		];
		state.lobster.tileX = 1;
		state.lobster.tileY = 1;
		// Trigger ink first (lobster within range; row y=1 in room AA is clear).
		state.lobster.tileX = 4;
		tickInk(state, 1000);
		expect(state.inkTiles.size).toBeGreaterThan(0);

		// Move lobster back to (1, 1) and throw a rock right at the octopus tile.
		state.lobster.tileX = 1;
		state.projectiles.push({
			spawnedAt: 1000,
			spawnX: 2,
			spawnY: 1,
			facing: 'right',
			tilesChecked: -1,
		});
		// 4 tiles to traverse → at 80ms each, finish at t=1000+320.
		tickProjectiles(state, 1000 + 80 * 4, () => {});
		expect(state.activeEnemies.length).toBe(0); // octopus killed
		expect(state.projectiles.length).toBe(0);
		// Use the imports defensively.
		void defeatEnemy;
		void enemyAt;
	});
});
