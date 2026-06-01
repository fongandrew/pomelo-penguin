import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseLevel } from '../../public/cheese-quest/src/level.js';
import {
	createInitialState,
	doorAt,
	doorThroughDir,
	enterRoom,
	GRID_H,
	GRID_W,
	isWallAt,
	TILE_SIZE,
} from '../../public/cheese-quest/src/world.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tinyLevelText = readFileSync(
	path.join(__dirname, '..', 'fixtures', 'level-tiny.txt'),
	'utf8',
);

describe('world', () => {
	it('exposes 64px tiles and a 10×10 grid (master spec § World Structure)', () => {
		expect(TILE_SIZE).toBe(64);
		expect(GRID_W).toBe(10);
		expect(GRID_H).toBe(10);
	});

	it('createInitialState returns a fresh, mutable state at default settings', () => {
		const s = createInitialState();
		expect(s.tickCount).toBe(0);
		expect(s.tickMs).toBe(200);
		expect(s.tapThresholdMs).toBe(80);
		expect(s.paused).toBe(false);
		expect(s.currentRoom.id).toBe('start');
		expect(s.currentRoom.w).toBe(GRID_W);
		expect(s.currentRoom.h).toBe(GRID_H);

		const spawn = s.currentRoom.spawn;
		expect(spawn).not.toBeNull();
		if (!spawn) return;
		const { x, y } = spawn;
		expect(s.lobster.tileX).toBe(x);
		expect(s.lobster.tileY).toBe(y);
		expect(s.lobster.facing).toBe('right');
		// Slide state starts at rest with visualX/Y synced to tileX/Y.
		expect(s.lobster.visualX).toBe(x);
		expect(s.lobster.visualY).toBe(y);
		expect(s.lobster.sliding).toBe(false);
		expect(s.lobster.continuous).toBe(false);
	});

	it('two calls to createInitialState return independent state objects', () => {
		const a = createInitialState();
		const b = createInitialState();
		a.tickCount = 99;
		expect(b.tickCount).toBe(0);
	});

	it('isWallAt: perimeter is wall, spawn tile is open', () => {
		const s = createInitialState();
		expect(isWallAt(s, 0, 0)).toBe(true);
		expect(isWallAt(s, 9, 9)).toBe(true);
		expect(isWallAt(s, s.lobster.tileX, s.lobster.tileY)).toBe(false);
	});

	it('isWallAt: out-of-bounds reads as wall (prevents off-grid movement)', () => {
		const s = createInitialState();
		expect(isWallAt(s, -1, 5)).toBe(true);
		expect(isWallAt(s, 5, -1)).toBe(true);
		expect(isWallAt(s, 10, 5)).toBe(true);
		expect(isWallAt(s, 5, 10)).toBe(true);
	});
});

describe('multi-room helpers (super-map format)', () => {
	it("createInitialState(level) starts in the level's spawn room", () => {
		const level = parseLevel(tinyLevelText, 0);
		const s = createInitialState(level);
		expect(s.currentRoomId).toBe('SS');
		expect(s.lobster.tileX).toBe(1);
		expect(s.lobster.tileY).toBe(1);
		expect(s.lobster.justTransitioned).toBe(false);
	});

	it('doorAt finds a door at its tile, returns null elsewhere', () => {
		const level = parseLevel(tinyLevelText, 0);
		const start = level.rooms['SS'];
		expect(start).toBeDefined();
		if (!start) return;
		// SS has its right-edge door at (9, 8); auto-paired to TT's (0, 8).
		const door = doorAt(start, 9, 8);
		expect(door?.destRoomId).toBe('TT');
		expect(door?.destX).toBe(0);
		expect(door?.destY).toBe(8);
		expect(doorAt(start, 5, 5)).toBeNull();
	});

	it('doorThroughDir reads the through-direction from edge position', () => {
		const level = parseLevel(tinyLevelText, 0);
		const start = level.rooms['SS'];
		const target = level.rooms['TT'];
		expect(start).toBeDefined();
		expect(target).toBeDefined();
		if (!start || !target) return;
		expect(doorThroughDir(start, 9, 8)).toBe('right');
		expect(doorThroughDir(target, 0, 8)).toBe('left');
		expect(doorThroughDir(start, 5, 5)).toBeNull();
	});

	it('enterRoom(roomId, x, y) places lobster on the destination tile and sets justTransitioned', () => {
		const level = parseLevel(tinyLevelText, 0);
		const s = createInitialState(level);
		enterRoom(s, 'TT', 0, 8);
		expect(s.currentRoomId).toBe('TT');
		expect(s.lobster.tileX).toBe(0);
		expect(s.lobster.tileY).toBe(8);
		expect(s.lobster.visualX).toBe(0);
		expect(s.lobster.justTransitioned).toBe(true);
		expect(s.lobster.sliding).toBe(false);
	});
});
