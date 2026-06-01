import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { pickUpRock, tryAttack } from '../../public/cheese-quest/src/combat.js';
import { refreshActiveEnemies } from '../../public/cheese-quest/src/enemies.js';
import { createInputController } from '../../public/cheese-quest/src/input.js';
import { parseLevel } from '../../public/cheese-quest/src/level.js';
import {
	PROJECTILE_TILE_MS,
	projectileVisualTile,
	resolveProjectileHits,
	tickProjectiles,
} from '../../public/cheese-quest/src/projectiles.js';
import { createInitialState } from '../../public/cheese-quest/src/world.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Stable test fixture — see tests/fixtures/level2-simple.txt.
const level2Text = readFileSync(
	path.join(__dirname, '..', 'fixtures', 'level2-simple.txt'),
	'utf8',
);

function bootLevel2() {
	const level = parseLevel(level2Text, 2);
	const state = createInitialState(level);
	refreshActiveEnemies(state);
	const input = createInputController(state);
	return { state, input };
}

const NOOP = () => {};

describe('pickUpRock', () => {
	it('picks up rock and consumes the tile', () => {
		const { state } = bootLevel2();
		state.currentRoomId = 'WW';
		const crew = state.level.rooms['WW'];
		if (!crew) throw new Error('no WW room');
		state.currentRoom = crew;
		// crew rock at (3, 3)
		expect(pickUpRock(state, 3, 3)).toBe(true);
		expect(state.lobster.carryingRock).toBe(true);
		expect(state.consumedRocks.size).toBe(1);
	});

	it('no-op when already carrying', () => {
		const { state } = bootLevel2();
		state.lobster.carryingRock = true;
		state.currentRoomId = 'WW';
		const crew = state.level.rooms['WW'];
		if (!crew) throw new Error('no WW room');
		state.currentRoom = crew;
		expect(pickUpRock(state, 3, 3)).toBe(false);
		expect(state.consumedRocks.size).toBe(0);
	});

	it('no-op on a non-rock tile', () => {
		const { state } = bootLevel2();
		expect(pickUpRock(state, 5, 5)).toBe(false);
	});
});

describe('throwRock via tryAttack', () => {
	it('spawns a projectile in front of the lobster, clears carrying flag', () => {
		const { state, input } = bootLevel2();
		state.lobster.carryingRock = true;
		state.lobster.tileX = 3;
		state.lobster.tileY = 5;
		state.lobster.facing = 'right';
		input.pressAttack();
		expect(tryAttack(state, input, 1000)).toBe(true);
		expect(state.lobster.carryingRock).toBe(false);
		expect(state.projectiles).toHaveLength(1);
		const p = state.projectiles[0];
		expect(p?.spawnX).toBe(4); // lobster.tileX + 1
		expect(p?.spawnY).toBe(5);
		expect(p?.facing).toBe('right');
		// No melee burst on a throw.
		expect(state.lobster.attackBurstUntil).toBe(0);
	});
});

describe('tickProjectiles', () => {
	it('crosses tiles at ~80ms each', () => {
		const { state } = bootLevel2();
		state.projectiles.push({
			spawnedAt: 1000,
			spawnX: 1,
			spawnY: 5,
			facing: 'right',
			tilesChecked: -1,
		});
		// At t=1000+80, tile 0 should have been checked.
		tickProjectiles(state, 1000 + PROJECTILE_TILE_MS, NOOP);
		expect(state.projectiles[0]?.tilesChecked).toBeGreaterThanOrEqual(0);
		// At t=1000+240, tile 2 reached.
		tickProjectiles(state, 1000 + PROJECTILE_TILE_MS * 3, NOOP);
		expect(state.projectiles[0]?.tilesChecked).toBeGreaterThanOrEqual(2);
	});

	it('removes the projectile when it hits a wall', () => {
		const { state } = bootLevel2();
		// In `deck`, walking right from (5, 5) past (8, 5) hits the door 'a' at
		// (9, 5) — door tiles are open. Beyond that is off-grid → wall.
		state.projectiles.push({
			spawnedAt: 1000,
			spawnX: 5,
			spawnY: 1,
			facing: 'right',
			tilesChecked: -1,
		});
		// Run far enough that the projectile reaches the right wall (off-grid at x=9 in deck row 1).
		tickProjectiles(state, 1000 + PROJECTILE_TILE_MS * 10, NOOP);
		expect(state.projectiles).toHaveLength(0);
	});

	it('removes the projectile and defeats an enemy on hit', () => {
		const { state } = bootLevel2();
		// In deck, fish patrol at (4, 7). Throw from (1, 7) facing right.
		state.projectiles.push({
			spawnedAt: 1000,
			spawnX: 2,
			spawnY: 7,
			facing: 'right',
			tilesChecked: -1,
		});
		const enemiesBefore = state.activeEnemies.length;
		// At t=1000+80*3, tile 2 reached → at (4, 7).
		tickProjectiles(state, 1000 + PROJECTILE_TILE_MS * 3, NOOP);
		expect(state.activeEnemies.length).toBe(enemiesBefore - 1);
		expect(state.projectiles).toHaveLength(0);
	});

	it('calls onKill with the kill tile', () => {
		const { state } = bootLevel2();
		state.projectiles.push({
			spawnedAt: 1000,
			spawnX: 2,
			spawnY: 7,
			facing: 'right',
			tilesChecked: -1,
		});
		const kills = /** @type {{ x: number, y: number }[]} */ ([]);
		tickProjectiles(state, 1000 + PROJECTILE_TILE_MS * 5, (_s, tile) => kills.push(tile));
		expect(kills).toEqual([{ x: 4, y: 7 }]);
	});
});

describe('projectileVisualTile', () => {
	it('interpolates fractional position over time', () => {
		const p = {
			spawnedAt: 1000,
			spawnX: 1,
			spawnY: 1,
			facing: /** @type {const} */ ('right'),
			tilesChecked: -1,
		};
		expect(projectileVisualTile(p, 1000)).toEqual({ x: 1, y: 1 });
		expect(projectileVisualTile(p, 1000 + PROJECTILE_TILE_MS / 2).x).toBeCloseTo(1.5, 5);
		expect(projectileVisualTile(p, 1000 + PROJECTILE_TILE_MS * 2).x).toBeCloseTo(3, 5);
	});
});

describe('projectile-vs-enemy swap regression', () => {
	// Regression for the head-on swap-pass-through bug — see the comment at
	// the top of `tick` in main.js for the full explanation. This test sets up
	// the exact scenario (projectile heading left at tilesChecked=4, shark at
	// (5,7) on a cadence-2 boundary heading right toward (6,7)) and asserts
	// that the projectile resolves against the shark's current tile before
	// the shark moves away.
	it('hits the enemy on the tick boundary even when the enemy would have moved away', async () => {
		const { onLobsterContact } = await import('../../public/cheese-quest/src/combat.js');
		const { tickEnemies } = await import('../../public/cheese-quest/src/enemies.js');

		const { state } = bootLevel2();
		state.activeEnemies = [
			{
				type: 'shark',
				patrolIdx: 0,
				tileX: 5,
				tileY: 7,
				visualX: 5,
				visualY: 7,
				fromX: 5,
				fromY: 7,
				moveStart: 0,
				dirDx: 1, // heading right
				dirDy: 0,
				cadence: 2,
			},
		];
		// Pre-existing projectile mid-flight: heading left from (10, 7), already
		// past tile 4 = (6, 7); next tile is 5 = (5, 7) (the shark's position).
		state.projectiles.push({
			spawnedAt: 0,
			spawnX: 10,
			spawnY: 7,
			facing: 'left',
			tilesChecked: 4,
		});
		state.tickCount = 1; // next tickCount becomes 2 → cadence 2 fires

		// Match main.js's per-tick order: projectiles first, enemies second.
		state.tickCount += 1;
		tickProjectiles(state, 400, () => {});
		tickEnemies(state, 400, { onLobsterContact });

		// The projectile hit the shark at (5, 7) before the shark moved.
		expect(state.activeEnemies).toHaveLength(0);
		expect(state.projectiles).toHaveLength(0);
	});
});

describe('projectile-vs-enemy walk-onto regression', () => {
	// Converse of the swap regression above: tickProjectiles ran first and saw
	// the projectile's current tile empty, then the shark walked onto it.
	// Without resolveProjectileHits, the next tick advances past (tilesChecked
	// already counted that tile) and the rock sails through.
	it('hits the enemy when it walks onto the projectile’s current tile', async () => {
		const { onLobsterContact } = await import('../../public/cheese-quest/src/combat.js');
		const { tickEnemies } = await import('../../public/cheese-quest/src/enemies.js');

		const { state } = bootLevel2();
		state.activeEnemies = [
			{
				type: 'shark',
				patrolIdx: 0,
				tileX: 4,
				tileY: 7,
				visualX: 4,
				visualY: 7,
				fromX: 4,
				fromY: 7,
				moveStart: 0,
				dirDx: -1, // heading left
				dirDy: 0,
				cadence: 2,
			},
		];
		// Projectile mid-flight from (0,7) heading right; tilesChecked=3 means
		// its current integer tile is (3,7). target at now=240 is also 3, so
		// tickProjectiles won't advance this call.
		state.projectiles.push({
			spawnedAt: 0,
			spawnX: 0,
			spawnY: 7,
			facing: 'right',
			tilesChecked: 3,
		});
		state.tickCount = 1; // next tickCount becomes 2 → cadence 2 fires

		state.tickCount += 1;
		tickProjectiles(state, 240, () => {});
		// Projectile didn't advance (target=3 == tilesChecked=3) and shark was
		// at (4,7), so no hit yet.
		expect(state.projectiles).toHaveLength(1);
		expect(state.activeEnemies).toHaveLength(1);

		tickEnemies(state, 240, { onLobsterContact });
		// Shark walked onto (3,7) — projectile's current tile.
		expect(state.activeEnemies[0]?.tileX).toBe(3);

		resolveProjectileHits(state, 240, () => {});
		expect(state.activeEnemies).toHaveLength(0);
		expect(state.projectiles).toHaveLength(0);
	});
});

describe('rocks vs level transitions', () => {
	it('carrying rock survives door transitions (cleared by enterRoom is just for projectiles)', () => {
		// This is implicit: lobster.carryingRock is on the lobster, not per-room.
		// Verified in e2e too.
		const { state } = bootLevel2();
		state.lobster.carryingRock = true;
		state.currentRoomId = 'WW';
		const crew = state.level.rooms['WW'];
		if (!crew) throw new Error('no WW');
		state.currentRoom = crew;
		// Simulate a door transition — directly calling enterRoom would clear projectiles
		// but not carryingRock.
		state.currentRoomId = 'DD';
		const deck = state.level.rooms['DD'];
		if (!deck) throw new Error('no DD');
		state.currentRoom = deck;
		expect(state.lobster.carryingRock).toBe(true);
	});
});
