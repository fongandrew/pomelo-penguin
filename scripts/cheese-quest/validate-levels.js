#!/usr/bin/env node
/**
 * Standalone Cheese Quest level validator. Parses every `levels/*.txt` file
 * (and `dialogue.txt`) with the same code path the game uses on boot, then
 * prints a per-level summary plus reachability + content sanity checks.
 *
 * Run with:
 *   node scripts/cheese-quest/validate-levels.js
 *   npm run cq:validate-levels
 *
 * Exits 1 if anything fails — wire into pre-commit / CI when you want to catch
 * level-authoring mistakes without spinning up the browser.
 */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseDialogue } from '../../public/cheese-quest/src/dialogue.js';
import { LevelParseError, parseLevel } from '../../public/cheese-quest/src/level.js';
import { TILE } from '../../public/cheese-quest/src/world.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LEVELS_DIR = path.resolve(__dirname, '..', '..', 'public', 'cheese-quest', 'levels');

const COLORS = process.stdout.isTTY
	? {
			red: (s) => `\x1b[31m${s}\x1b[0m`,
			green: (s) => `\x1b[32m${s}\x1b[0m`,
			yellow: (s) => `\x1b[33m${s}\x1b[0m`,
			cyan: (s) => `\x1b[36m${s}\x1b[0m`,
			dim: (s) => `\x1b[2m${s}\x1b[0m`,
			bold: (s) => `\x1b[1m${s}\x1b[0m`,
		}
	: {
			red: (s) => s,
			green: (s) => s,
			yellow: (s) => s,
			cyan: (s) => s,
			dim: (s) => s,
			bold: (s) => s,
		};

let totalErrors = 0;

function fail(...args) {
	totalErrors += 1;
	console.error(COLORS.red('✗'), ...args);
}

function ok(...args) {
	console.log(COLORS.green('✓'), ...args);
}

/** @param {string} filename */
function levelNumberFor(filename) {
	const m = /^level(\d+)\.txt$/.exec(filename);
	return m ? Number(m[1]) : 0; // 0 for non-numbered (debug-gallery)
}

/** @param {import('../public/cheese-quest/src/world.js').Level} level */
function summarize(level) {
	let cheese = 0;
	let rocks = 0;
	let doors = 0;
	const enemies = { jellyfish: 0, shark: 0, octopus: 0 };
	const rooms = Object.values(level.rooms);

	for (const room of rooms) {
		cheese += room.cheeseTiles.length;
		rocks += room.rockTiles.length;
		doors += room.doors.length;
		for (const p of room.patrols) enemies[p.type] += 1;
	}

	return { cheese, rocks, doors, enemies, roomCount: rooms.length };
}

/**
 * Flood-fill open tiles in a room into connected components. Walls are
 * impassable; everything else (doors, cheese, rocks, finish, patrol anchors)
 * is treated as floor for lobster movement purposes. Returns a `comp[y][x]`
 * grid of component ids (-1 for walls) plus the total count.
 *
 * @param {import('../../public/cheese-quest/src/world.js').Room} room
 */
function computeComponents(room) {
	const h = room.h;
	const w = room.w;
	const comp = Array.from({ length: h }, () => new Array(w).fill(-1));
	let count = 0;
	for (let y0 = 0; y0 < h; y0++) {
		for (let x0 = 0; x0 < w; x0++) {
			if (room.tiles[y0]?.[x0] === TILE.WALL) continue;
			if (comp[y0][x0] !== -1) continue;
			const id = count++;
			comp[y0][x0] = id;
			const queue = [[x0, y0]];
			while (queue.length) {
				const [cx, cy] = /** @type {[number, number]} */ (queue.shift());
				for (const [dx, dy] of [
					[1, 0],
					[-1, 0],
					[0, 1],
					[0, -1],
				]) {
					const nx = cx + dx;
					const ny = cy + dy;
					if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
					if (room.tiles[ny]?.[nx] === TILE.WALL) continue;
					if (comp[ny][nx] !== -1) continue;
					comp[ny][nx] = id;
					queue.push([nx, ny]);
				}
			}
		}
	}
	return { comp, count };
}

/**
 * Tile-level reachability: BFS over (roomId, componentId) nodes connected by
 * door pairings. Catches cases where a door's tile is walled off from the
 * lobster's actual approach path inside the room — which a coarse room-graph
 * BFS misses (it would happily count an unreachable door as "the rooms are
 * connected"). Also catches stranded cheese, rocks, and finish tiles.
 *
 * @param {import('../../public/cheese-quest/src/world.js').Level} level
 * @returns {string[]}
 */
function reachability(level) {
	const errors = [];
	/** @type {Map<string, ReturnType<typeof computeComponents>>} */
	const roomComps = new Map();
	for (const [id, room] of Object.entries(level.rooms)) {
		roomComps.set(id, computeComponents(room));
	}

	/** @param {string} roomId @param {number} x @param {number} y */
	const compAt = (roomId, x, y) => {
		const rc = roomComps.get(roomId);
		return rc?.comp[y]?.[x] ?? -1;
	};

	/** @type {Map<string, Set<string>>} */
	const adj = new Map();
	/** @param {string} a @param {string} b */
	const addEdge = (a, b) => {
		if (!adj.has(a)) adj.set(a, new Set());
		if (!adj.has(b)) adj.set(b, new Set());
		adj.get(a)?.add(b);
		adj.get(b)?.add(a);
	};

	for (const [id, room] of Object.entries(level.rooms)) {
		for (const door of room.doors) {
			const src = compAt(id, door.x, door.y);
			const dst = compAt(door.destRoomId, door.destX, door.destY);
			if (src < 0 || dst < 0) continue;
			addEdge(`${id}:${src}`, `${door.destRoomId}:${dst}`);
		}
	}

	const startRoom = level.rooms[level.startRoomId];
	if (!startRoom) {
		errors.push(`Spawn room "${level.startRoomId}" not found`);
		return errors;
	}
	const startComp = compAt(level.startRoomId, startRoom.spawn.x, startRoom.spawn.y);
	if (startComp < 0) {
		errors.push(
			`Spawn tile (${level.startRoomId} at ${startRoom.spawn.x},${startRoom.spawn.y}) is in a wall`,
		);
		return errors;
	}

	const visited = new Set([`${level.startRoomId}:${startComp}`]);
	const queue = [`${level.startRoomId}:${startComp}`];
	while (queue.length) {
		const node = /** @type {string} */ (queue.shift());
		for (const n of adj.get(node) ?? []) {
			if (visited.has(n)) continue;
			visited.add(n);
			queue.push(n);
		}
	}

	// Per-room "useful component" set: a component in a room is *enterable* iff
	// it contains the spawn (for the spawn room only) or at least one door
	// (regardless of where that door leads). An item in a non-enterable
	// component is walled off purely by the room's own geometry — flag that
	// distinctly from "the room/component is just disconnected from spawn",
	// because the fix is local (move a wall) instead of structural.
	/** @type {Map<string, Set<number>>} */
	const enterableInRoom = new Map();
	for (const [id, room] of Object.entries(level.rooms)) {
		const set = new Set();
		for (const door of room.doors) {
			const c = compAt(id, door.x, door.y);
			if (c >= 0) set.add(c);
		}
		if (id === level.startRoomId) {
			const c = compAt(id, room.spawn.x, room.spawn.y);
			if (c >= 0) set.add(c);
		}
		enterableInRoom.set(id, set);
	}

	/**
	 * @param {string} roomId
	 * @param {{ x: number, y: number }} loc
	 * @param {string} label
	 */
	const reportIfStranded = (roomId, loc, label) => {
		const c = compAt(roomId, loc.x, loc.y);
		if (c < 0) {
			errors.push(`${label} in "${roomId}" at (${loc.x}, ${loc.y}) is on a wall tile`);
			return;
		}
		const enterable = enterableInRoom.get(roomId)?.has(c) ?? false;
		const reached = visited.has(`${roomId}:${c}`);
		if (!enterable) {
			// Local geometry bug: this pocket of the room has no doors and isn't
			// the spawn pocket — nothing the lobster can do will get it here.
			errors.push(
				`${label} in "${roomId}" at (${loc.x}, ${loc.y}) is in a walled-off pocket — no door (or spawn) in its component`,
			);
		} else if (!reached) {
			// Component has at least one door, but the door graph from spawn
			// never makes it back here — the level structure is the issue.
			errors.push(
				`${label} in "${roomId}" at (${loc.x}, ${loc.y}) is in a region disconnected from spawn`,
			);
		}
	};

	for (const [id, room] of Object.entries(level.rooms)) {
		const rc = roomComps.get(id);
		if (!rc) continue;
		let any = false;
		for (let c = 0; c < rc.count; c++) {
			if (visited.has(`${id}:${c}`)) {
				any = true;
				break;
			}
		}
		if (!any) {
			errors.push(`Room "${id}" is unreachable from spawn (no door tile reachable in-room)`);
			continue;
		}
		for (const cheese of room.cheeseTiles) reportIfStranded(id, cheese, 'Cheese');
		for (const rock of room.rockTiles) reportIfStranded(id, rock, 'Rock');
		for (const door of room.doors) {
			const c = compAt(id, door.x, door.y);
			if (c < 0 || !visited.has(`${id}:${c}`)) {
				errors.push(
					`Door in "${id}" at (${door.x}, ${door.y}) → "${door.destRoomId}" is walled off from spawn`,
				);
			}
		}
	}

	const finishRoom = Object.values(level.rooms).find((r) => r.finish);
	if (finishRoom && finishRoom.finish) {
		reportIfStranded(finishRoom.id, finishRoom.finish, 'Finish flag');
	}
	return errors;
}

/** @param {string} filename @param {string} text */
function validateLevelFile(filename, text) {
	const levelN = levelNumberFor(filename);
	console.log();
	console.log(COLORS.bold(COLORS.cyan(`▸ ${filename}`)));

	let level;
	try {
		level = parseLevel(text, levelN);
	} catch (e) {
		const err = /** @type {LevelParseError | Error} */ (e);
		const roomId = e instanceof LevelParseError ? err.roomId : null;
		fail('parse failed:', err.message, roomId ? COLORS.dim(`  [room: ${roomId}]`) : '');
		return;
	}

	const s = summarize(level);
	console.log(`  name:  ${level.name}`);
	console.log(`  theme: ${level.theme}    spawn: ${level.startRoomId}`);
	console.log(
		`  rooms: ${s.roomCount}    doors: ${s.doors / 2} (${s.doors} tiles, paired)    cheese: ${s.cheese}    rocks: ${s.rocks}`,
	);
	const enemyParts = [];
	for (const [t, n] of Object.entries(s.enemies)) {
		if (n > 0) enemyParts.push(`${t}: ${n}`);
	}
	console.log(`  enemies: ${enemyParts.length ? enemyParts.join(', ') : '(none)'}`);

	const reachErrors = reachability(level);
	if (reachErrors.length) {
		for (const msg of reachErrors) fail('  reachability:', msg);
	} else {
		ok(`  reachability: all ${s.roomCount} rooms reachable from spawn`);
	}

	if (s.doors % 2 !== 0) {
		fail(`  doors: odd door tile count (${s.doors}) — pairing is broken`);
	}
}

function validateDialogueFile() {
	const dialoguePath = path.join(LEVELS_DIR, 'dialogue.txt');
	console.log();
	console.log(COLORS.bold(COLORS.cyan('▸ dialogue.txt')));
	let text;
	try {
		text = readFileSync(dialoguePath, 'utf8');
	} catch {
		console.log(COLORS.dim('  (no dialogue.txt — skipping)'));
		return;
	}

	let entries;
	try {
		entries = parseDialogue(text);
	} catch (e) {
		fail('parse failed:', /** @type {Error} */ (e).message);
		return;
	}

	console.log(`  entries: ${entries.size}`);
	let totalVariants = 0;
	for (const [key, entry] of entries) {
		totalVariants += entry.variants.length;
		const variantNote = entry.variants.length > 1 ? ` (${entry.variants.length} variants)` : '';
		console.log(`    [${key}] ${entry.portrait} ${entry.name}${variantNote}`);
	}
	console.log(`  total variants: ${totalVariants}`);

	// Warn (don't fail) if any expected trigger is missing — these are just
	// the keys main.js / movement.js / dialogue.js fire.
	const expected = [
		'intro',
		'cheese_pickup',
		'flag_incomplete',
		'first_rock_seen',
		'level2_start',
		'level3_start',
		'level1_complete',
		'level2_complete',
		'level3_complete',
	];
	const missing = expected.filter((k) => !entries.has(k));
	if (missing.length > 0) {
		console.log(COLORS.yellow('  ⚠ missing expected triggers:'), missing.join(', '));
	}
}

function main() {
	console.log(COLORS.bold('Level validator'));
	console.log(COLORS.dim(LEVELS_DIR));

	const files = readdirSync(LEVELS_DIR)
		.filter((f) => f.endsWith('.txt') && f !== 'dialogue.txt')
		.sort();

	if (files.length === 0) {
		fail('No level files found.');
	}

	for (const f of files) {
		const text = readFileSync(path.join(LEVELS_DIR, f), 'utf8');
		validateLevelFile(f, text);
	}
	validateDialogueFile();

	console.log();
	if (totalErrors > 0) {
		console.log(COLORS.red(COLORS.bold(`✗ ${totalErrors} error(s)`)));
		process.exit(1);
	} else {
		console.log(COLORS.green(COLORS.bold('✓ all levels valid')));
	}
}

main();
