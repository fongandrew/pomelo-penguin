import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { LevelParseError, parseLevel } from '../../public/cheese-quest/src/level.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tinyLevelText = readFileSync(
	path.join(__dirname, '..', 'fixtures', 'level-tiny.txt'),
	'utf8',
);
const level1Text = readFileSync(
	path.join(__dirname, '..', '..', 'public', 'cheese-quest', 'levels', 'level1.txt'),
	'utf8',
);
const level2Text = readFileSync(
	path.join(__dirname, '..', '..', 'public', 'cheese-quest', 'levels', 'level2.txt'),
	'utf8',
);

describe('parseLevel — golden file', () => {
	it('parses the tiny fixture: name, theme, super-map, rooms, doors auto-paired', () => {
		const level = parseLevel(tinyLevelText, 0);
		expect(level.name).toBe('Tiny Test Level');
		expect(level.theme).toBe('seaweed');
		expect(level.startRoomId).toBe('SS');
		expect(Object.keys(level.rooms).sort()).toEqual(['SS', 'TT']);

		const start = level.rooms['SS'];
		expect(start).toBeDefined();
		if (!start) return;
		expect(start.w).toBe(10);
		expect(start.h).toBe(10);
		expect(start.spawn).toEqual({ x: 1, y: 1 });
		expect(start.finish).toBeNull();
		expect(start.cheeseTiles).toEqual([{ x: 3, y: 2 }]);
		expect(start.patrols).toEqual([{ type: 'jellyfish', x: 4, y: 4 }]);
		expect(start.doors).toEqual([{ x: 9, y: 8, destRoomId: 'TT', destX: 0, destY: 8 }]);

		const target = level.rooms['TT'];
		expect(target).toBeDefined();
		if (!target) return;
		expect(target.spawn).toBeNull();
		expect(target.finish).toEqual({ x: 5, y: 4 });
		expect(target.doors).toEqual([{ x: 0, y: 8, destRoomId: 'SS', destX: 9, destY: 8 }]);
	});

	it('parses the real level1.txt with all 10 rooms and door pairings intact', () => {
		const level = parseLevel(level1Text, 1);
		expect(level.name).toBe('Level 1 — The Seaweed Shallows');
		expect(level.theme).toBe('seaweed');
		expect(Object.keys(level.rooms).length).toBe(10);
		expect(level.rooms['SS']?.spawn).toEqual({ x: 1, y: 1 });
		expect(level.rooms['GG']).toBeDefined();
		expect(level.rooms['AA']?.finish).toBeTruthy();
	});

	it('parses the real level2.txt with all 20 rooms', () => {
		const level = parseLevel(level2Text, 2);
		expect(Object.keys(level.rooms).length).toBe(20);
		expect(level.startRoomId).toBe('AA');
		expect(level.rooms['TT']?.finish).toBeTruthy();
		// Sanity-check a couple of mid-graph rooms parsed cleanly.
		expect(level.rooms['MM']).toBeDefined();
		expect(level.rooms['BB']).toBeDefined();
	});
});

describe('parseLevel — validation errors', () => {
	/**
	 * @param {string} text
	 * @param {{ match: RegExp, roomId?: string | null }} expected
	 */
	function expectThrows(text, expected) {
		try {
			parseLevel(text, 0);
		} catch (e) {
			expect(e).toBeInstanceOf(LevelParseError);
			const err = /** @type {LevelParseError} */ (e);
			expect(err.message).toMatch(expected.match);
			if (expected.roomId !== undefined) expect(err.roomId).toBe(expected.roomId);
			return;
		}
		throw new Error('expected parseLevel to throw');
	}

	it('rejects a level with no spawn (no L anywhere)', () => {
		const text = tinyLevelText.replace('#L.......#', '#........#');
		expectThrows(text, { match: /No room contains an "L"/ });
	});

	it('rejects a level with two L spawns', () => {
		const text = tinyLevelText.replace('#..C.....#', '#L.C.....#');
		expectThrows(text, { match: /more than one lobster spawn/, roomId: 'SS' });
	});

	it('rejects a level with no F (across all rooms)', () => {
		const text = tinyLevelText.replace('#....F...#', '#........#');
		expectThrows(text, { match: /must have exactly 1 finish/ });
	});

	it('rejects a non-rectangular room', () => {
		// Make TT's first row 9 chars instead of 10.
		const text = tinyLevelText.replace('[TT]\n##########', '[TT]\n#########');
		expectThrows(text, { match: /not rectangular/, roomId: 'TT' });
	});

	it('rejects an unknown character in the grid', () => {
		const text = tinyLevelText.replace('#..C.....#', '#..C..X..#');
		expectThrows(text, { match: /Unknown character "X"/, roomId: 'SS' });
	});

	it('rejects an unknown theme', () => {
		const text = tinyLevelText.replace('theme: seaweed', 'theme: lava');
		expectThrows(text, { match: /Unknown theme "lava"/ });
	});

	it('rejects a door on an edge with no map neighbor', () => {
		// Add a door on TT's bottom edge — TT has no neighbor below in the map.
		const text = tinyLevelText.replace('_........#\n##########', '_........#\n####_#####');
		expectThrows(text, { match: /no map neighbor on that side/, roomId: 'TT' });
	});

	it('rejects mismatched door positions (cross-axis)', () => {
		// Move TT's left-edge door from y=8 to y=4 — SS's right is still at y=8 → no match.
		// Replace TT's empty row 4 (`#....F...#`) with a left-door variant, and
		// TT's row-8 door line (`_........#`) with a wall row.
		const text = tinyLevelText
			.replace('_........#\n##########', '#........#\n##########')
			.replace('#....F...#', '_...F....#');
		expect(text).not.toBe(tinyLevelText);
		// Pairing iterates rooms in declaration order; SS is checked first and finds
		// no match in TT → error reported on SS.
		expectThrows(text, { match: /no matching door/, roomId: 'SS' });
	});

	it('rejects map declaring a room without a [XX] grid block', () => {
		// Add a phantom room "ZZ" to the map without a [ZZ] block.
		const text = tinyLevelText.replace('  [SS][TT]', '  [SS][TT][ZZ]');
		expectThrows(text, { match: /no \[ZZ\] grid block/, roomId: 'ZZ' });
	});

	it('rejects a [XX] grid block with no map entry', () => {
		const text = `${tinyLevelText}\n[QQ]\n##########\n#........#\n#........#\n#........#\n#........#\n#........#\n#........#\n#........#\n#........#\n##########\n`;
		expectThrows(text, { match: /\[QQ\] has no map entry/, roomId: 'QQ' });
	});

	it('rejects a duplicate room ID in the map', () => {
		const text = tinyLevelText.replace('  [SS][TT]', '  [SS][SS]');
		expectThrows(text, { match: /Duplicate room ID/ });
	});

	it('rejects a malformed map cell (missing brackets)', () => {
		const text = tinyLevelText.replace('  [SS][TT]', '  [SS] TT ');
		expectThrows(text, { match: /malformed/ });
	});

	it('rejects a map row whose length is not a multiple of 4', () => {
		const text = tinyLevelText.replace('  [SS][TT]', '  [SS][TT]X');
		expectThrows(text, { match: /must be a multiple of 4/ });
	});

	it('rejects a non-alphanumeric room ID in the map', () => {
		const text = tinyLevelText.replace('  [SS][TT]', '  [SS][T!]');
		expectThrows(text, { match: /must be 2 alphanumeric/ });
	});

	it('rejects a door not on a perimeter edge', () => {
		// Place a door in the interior of SS.
		const text = tinyLevelText.replace('#..C.....#', '#..C.._..#');
		expectThrows(text, { match: /not on a perimeter edge/, roomId: 'SS' });
	});
});
