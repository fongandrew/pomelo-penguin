import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseLevel } from '../../public/cheese-quest/src/level.js';
import {
	applyLevel,
	cheeseRemainingInLevel,
	collectCheeseAt,
	createInitialState,
	isFinishAt,
} from '../../public/cheese-quest/src/world.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tinyLevelText = readFileSync(
	path.join(__dirname, '..', 'fixtures', 'level-tiny.txt'),
	'utf8',
);
const level1Text = readFileSync(
	path.join(__dirname, '..', '..', 'public', 'cheese-quest', 'levels', 'level1.txt'),
	'utf8',
);

describe('cheese tracking', () => {
	it('cheeseRemainingInLevel sums cheese tiles across rooms', () => {
		const level1 = parseLevel(level1Text, 1);
		const state = createInitialState(level1);
		const totalAcrossRooms = Object.values(level1.rooms).reduce(
			(n, r) => n + r.cheeseTiles.length,
			0,
		);
		expect(totalAcrossRooms).toBeGreaterThan(0);
		expect(cheeseRemainingInLevel(state)).toBe(totalAcrossRooms);
	});

	it('collectCheeseAt is idempotent — second call does not double-decrement', () => {
		const level = parseLevel(tinyLevelText, 0);
		const state = createInitialState(level);
		// tinyLevel start has cheese at (3, 2)
		expect(collectCheeseAt(state, 3, 2)).toBe(true);
		expect(collectCheeseAt(state, 3, 2)).toBe(false);
		expect(state.collectedCheese.size).toBe(1);
	});

	it('collectCheeseAt rejects non-cheese tiles', () => {
		const level = parseLevel(tinyLevelText, 0);
		const state = createInitialState(level);
		expect(collectCheeseAt(state, 5, 5)).toBe(false);
		expect(state.collectedCheese.size).toBe(0);
	});

	it('cheese stays collected across room re-entries', () => {
		const level1 = parseLevel(level1Text, 1);
		const state = createInitialState(level1);
		// SS (start) has cheese at (3, 3) per level1.txt
		expect(collectCheeseAt(state, 3, 3)).toBe(true);
		const remainingAfterFirst = cheeseRemainingInLevel(state);
		// Switch to garden (GG), then back to start (SS). Collected count unchanged.
		state.currentRoomId = 'GG';
		const garden = level1.rooms['GG'];
		if (!garden) throw new Error('GG missing');
		state.currentRoom = garden;
		state.currentRoomId = 'SS';
		const start = level1.rooms['SS'];
		if (!start) throw new Error('SS missing');
		state.currentRoom = start;
		expect(cheeseRemainingInLevel(state)).toBe(remainingAfterFirst);
	});
});

describe('isFinishAt', () => {
	it('returns true on the finish flag tile, false elsewhere', () => {
		const level = parseLevel(tinyLevelText, 0);
		const state = createInitialState(level);
		expect(isFinishAt(state, 5, 4)).toBe(false); // SS room has no finish
		const target = level.rooms['TT'];
		if (!target) throw new Error('TT missing');
		state.currentRoomId = 'TT';
		state.currentRoom = target;
		expect(isFinishAt(state, 5, 4)).toBe(true);
		expect(isFinishAt(state, 5, 5)).toBe(false);
	});
});

describe('applyLevel reset', () => {
	it('resets per-level state but keeps maxHearts pool', () => {
		const level1 = parseLevel(level1Text, 1);
		const state = createInitialState(level1);
		// Simulate progress
		state.collectedCheese.add('SS:3:3');
		state.defeatedEnemies.add('SS:0');
		state.lobster.maxHearts = 5;
		state.lobster.hearts = 1;
		state.lobster.carryingRock = true;
		state.lobster.justTransitioned = true;

		applyLevel(state, level1); // reset to fresh level1

		expect(state.collectedCheese.size).toBe(0);
		expect(state.defeatedEnemies.size).toBe(0);
		expect(state.lobster.carryingRock).toBe(false);
		expect(state.lobster.justTransitioned).toBe(false);
		// Hearts refilled to pool size; pool itself preserved.
		expect(state.lobster.maxHearts).toBe(5);
		expect(state.lobster.hearts).toBe(5);
		// Lobster placed at spawn.
		expect(state.lobster.tileX).toBe(1);
		expect(state.lobster.tileY).toBe(1);
	});
});
