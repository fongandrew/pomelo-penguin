/**
 * Level loader — fetches a plain-text level file and parses it.
 *
 * Format (super-map style):
 *
 *   name: Level 1 — The Seaweed Shallows
 *   theme: seaweed
 *   map:
 *     [SS][GG]
 *     [PP][AA]
 *
 *   [SS]
 *   ##########
 *   #L.......#
 *   ...
 *   #........_     ← right-edge door (any row), pairs with GG's left at same y
 *
 * Each `[XX]` cell in the `map:` block is a unique 2-character room ID.
 * `[  ]` (two spaces between brackets) marks an empty cell. Adjacent room
 * cells (left/right or up/down) connect through doors placed at matching
 * edge positions in their grids — the parser auto-pairs by edge +
 * cross-axis position, no labels needed.
 *
 * Validation is loud: bad files throw `LevelParseError` with the offending
 * room ID. Boot path catches and renders an error panel.
 */

import { TILE } from './world.js';

/** @typedef {import('./world.js').Level} Level */
/** @typedef {import('./world.js').ParsedRoom} ParsedRoom */
/** @typedef {import('./world.js').DoorInstance} DoorInstance */
/** @typedef {import('./world.js').Patrol} Patrol */
/** @typedef {import('./world.js').PatrolType} PatrolType */
/** @typedef {import('./world.js').Theme} Theme */
/** @typedef {import('./world.js').TileType} TileType */

/** @typedef {'left' | 'right' | 'up' | 'down'} Edge */

export class LevelParseError extends Error {
	/**
	 * @param {string} message
	 * @param {string | null} [roomId]
	 */
	constructor(message, roomId = null) {
		super(message);
		this.name = 'LevelParseError';
		/** @type {string | null} */
		this.roomId = roomId;
	}
}

const DOOR_TILE_CHAR = '_';

const PATROL_LETTERS = /** @type {Record<string, PatrolType>} */ ({
	j: 'jellyfish',
	s: 'shark',
	k: 'octopus',
});

/**
 * Fetch a level file and parse it.
 *
 * @param {string} url  Use absolute paths (`/cheese-quest/levels/levelN.txt`) so the URL
 *   doesn't depend on whether the user visited with a trailing slash.
 * @param {number} levelN
 * @returns {Promise<Level>}
 */
export async function loadLevelFromUrl(url, levelN) {
	const res = await fetch(url);
	if (!res.ok) {
		throw new LevelParseError(`Failed to fetch ${url}: HTTP ${res.status}`);
	}
	const text = await res.text();
	return parseLevel(text, levelN);
}

/**
 * @param {string} text
 * @param {number} levelN
 * @returns {Level}
 */
export function parseLevel(text, levelN) {
	const lines = text.split('\n');

	const firstRoomBlockIdx = lines.findIndex((l) => /^\[[^\]]+\]\s*$/.test(l));
	if (firstRoomBlockIdx < 0) {
		throw new LevelParseError('No [room] blocks found in level file');
	}

	const headerLines = lines.slice(0, firstRoomBlockIdx);
	const gridLines = lines.slice(firstRoomBlockIdx);

	const header = parseHeader(headerLines);
	const gridRooms = parseGrids(gridLines);

	/** @type {Record<string, ParsedRoom>} */
	const rooms = {};

	// Every map cell must have a corresponding [X] block.
	for (const id of header.roomIds) {
		const grid = gridRooms[id];
		if (!grid) {
			throw new LevelParseError(`Map declares room "${id}" but no [${id}] grid block`, id);
		}
		const pos = header.positions.get(id) ?? { x: 0, y: 0 };
		rooms[id] = buildRoom(id, grid, pos.x, pos.y);
	}
	// And every [X] block must have a map cell.
	for (const id of Object.keys(gridRooms)) {
		if (!header.roomIds.has(id)) {
			throw new LevelParseError(`Grid block [${id}] has no map entry`, id);
		}
	}

	pairDoors(rooms, header.adjacency);
	const startRoomId = findStartRoom(rooms);

	/** @type {Level} */
	const level = {
		levelN,
		name: header.name,
		theme: header.theme,
		startRoomId,
		rooms,
	};

	validateLevel(level);
	return level;
}

/**
 * @typedef {object} ParsedHeader
 * @property {string} name
 * @property {Theme} theme
 * @property {Set<string>} roomIds
 * @property {Map<string, { x: number, y: number }>} positions
 * @property {Map<string, Partial<Record<Edge, string>>>} adjacency
 */

/**
 * @param {string[]} lines
 * @returns {ParsedHeader}
 */
function parseHeader(lines) {
	let name = '';
	/** @type {Theme | ''} */
	let theme = '';
	/** @type {string[]} */
	const mapRows = [];

	let inMapBlock = false;

	for (const raw of lines) {
		// Comments OUTSIDE a grid: lines whose first non-space char is `#`.
		if (/^\s*#/.test(raw)) continue;
		// Blank lines: end the map block if we're in it; otherwise ignored.
		if (!raw.trim()) {
			if (inMapBlock) inMapBlock = false;
			continue;
		}

		if (inMapBlock) {
			// Indented row → map content. Strip leading whitespace.
			const stripped = raw.replace(/^\s+/, '');
			mapRows.push(stripped);
			continue;
		}

		const trimmed = raw.trim();
		const colon = trimmed.indexOf(':');
		if (colon < 0) {
			throw new LevelParseError(`Bad header line: "${raw}"`);
		}
		const key = trimmed.slice(0, colon).trim();
		const value = trimmed.slice(colon + 1).trim();
		if (key === 'name') name = value;
		else if (key === 'theme') theme = parseTheme(value);
		else if (key === 'map') {
			if (value) {
				throw new LevelParseError(
					`'map:' should be empty (followed by an indented map block)`,
				);
			}
			inMapBlock = true;
		} else throw new LevelParseError(`Unknown top-level key: "${key}"`);
	}

	if (!name) throw new LevelParseError('Header missing "name:"');
	if (!theme) throw new LevelParseError('Header missing "theme:"');
	if (mapRows.length === 0) throw new LevelParseError('Header missing "map:" block');

	const { roomIds, positions } = collectMapRooms(mapRows);
	const adjacency = buildAdjacency(positions);

	return { name, theme, roomIds, positions, adjacency };
}

/**
 * @param {string[]} mapRows
 */
function collectMapRooms(mapRows) {
	/** @type {Set<string>} */
	const roomIds = new Set();
	/** @type {Map<string, { x: number, y: number }>} */
	const positions = new Map();
	for (let y = 0; y < mapRows.length; y++) {
		const row = mapRows[y] ?? '';
		if (row.length % 4 !== 0) {
			throw new LevelParseError(
				`Map row ${y + 1} has length ${row.length}; each cell is 4 chars ("[XX]" or "[  ]") so the row length must be a multiple of 4`,
			);
		}
		const w = row.length / 4;
		for (let x = 0; x < w; x++) {
			const cell = row.slice(x * 4, x * 4 + 4);
			if (cell[0] !== '[' || cell[3] !== ']') {
				throw new LevelParseError(
					`Map row ${y + 1} cell ${x + 1} ("${cell}") is malformed — expected "[XX]" with literal brackets`,
				);
			}
			const id = cell.slice(1, 3);
			if (id === '  ') continue;
			if (!/^[A-Za-z0-9]{2}$/.test(id)) {
				throw new LevelParseError(
					`Bad room ID "${id}" in map at row ${y + 1} cell ${x + 1} — must be 2 alphanumeric characters (or "  " for an empty cell)`,
				);
			}
			if (positions.has(id)) {
				throw new LevelParseError(`Duplicate room ID "${id}" in map`);
			}
			roomIds.add(id);
			positions.set(id, { x, y });
		}
	}
	return { roomIds, positions };
}

/**
 * @param {Map<string, { x: number, y: number }>} positions
 * @returns {Map<string, Partial<Record<Edge, string>>>}
 */
function buildAdjacency(positions) {
	/** @type {Map<string, Partial<Record<Edge, string>>>} */
	const adjacency = new Map();
	for (const [id, pos] of positions) {
		/** @type {Partial<Record<Edge, string>>} */
		const adj = {};
		for (const [otherId, otherPos] of positions) {
			if (otherId === id) continue;
			if (otherPos.y === pos.y) {
				if (otherPos.x === pos.x - 1) adj.left = otherId;
				else if (otherPos.x === pos.x + 1) adj.right = otherId;
			}
			if (otherPos.x === pos.x) {
				if (otherPos.y === pos.y - 1) adj.up = otherId;
				else if (otherPos.y === pos.y + 1) adj.down = otherId;
			}
		}
		adjacency.set(id, adj);
	}
	return adjacency;
}

/** @param {string} value @returns {Theme} */
function parseTheme(value) {
	if (value === 'seaweed' || value === 'shipwreck' || value === 'coral') return value;
	throw new LevelParseError(`Unknown theme "${value}"; expected seaweed | shipwreck | coral`);
}

/**
 * @param {string[]} lines
 * @returns {Record<string, string[]>}
 */
function parseGrids(lines) {
	/** @type {Record<string, string[]>} */
	const grids = {};
	/** @type {string | null} */
	let currentRoomId = null;
	/** @type {string[]} */
	let currentLines = [];
	const flush = () => {
		if (currentRoomId !== null) grids[currentRoomId] = currentLines;
	};

	for (const raw of lines) {
		const headerMatch = /^\[([^\]]+)\]\s*$/.exec(raw);
		if (headerMatch) {
			flush();
			currentRoomId = headerMatch[1] ?? null;
			currentLines = [];
			continue;
		}
		if (currentRoomId === null) continue;
		if (!raw.trim()) {
			if (currentLines.length > 0) {
				flush();
				currentRoomId = null;
				currentLines = [];
			}
			continue;
		}
		currentLines.push(raw);
	}
	flush();
	return grids;
}

/**
 * Parse one room's grid into a ParsedRoom. Door tiles are recorded with empty
 * destRoomId/destX/destY — `pairDoors` fills those in afterward.
 *
 * @param {string} id
 * @param {string[]} grid
 * @param {number} mapX
 * @param {number} mapY
 * @returns {ParsedRoom}
 */
function buildRoom(id, grid, mapX, mapY) {
	if (grid.length === 0) {
		throw new LevelParseError(`Room "${id}" has no grid lines`, id);
	}
	const w = grid[0]?.length ?? 0;
	const h = grid.length;
	for (let y = 0; y < h; y++) {
		const row = grid[y];
		if (row === undefined || row.length !== w) {
			throw new LevelParseError(
				`Room "${id}" is not rectangular: row ${y} has width ${row?.length ?? 0}, expected ${w}`,
				id,
			);
		}
	}

	/** @type {TileType[][]} */
	const tiles = Array.from(
		{ length: h },
		() => /** @type {TileType[]} */ (new Array(w).fill(TILE.OPEN)),
	);
	/** @type {import('./world.js').TileCoord | null} */
	let spawn = null;
	/** @type {import('./world.js').TileCoord | null} */
	let finish = null;
	/** @type {DoorInstance[]} */
	const doors = [];
	/** @type {Patrol[]} */
	const patrols = [];
	/** @type {import('./world.js').TileCoord[]} */
	const cheeseTiles = [];
	/** @type {import('./world.js').TileCoord[]} */
	const rockTiles = [];

	for (let y = 0; y < h; y++) {
		const row = grid[y] ?? '';
		for (let x = 0; x < w; x++) {
			const ch = row[x];
			if (ch === undefined) continue;
			const rowTiles = tiles[y];
			if (!rowTiles) continue;
			if (ch === '.') continue;
			if (ch === '#') {
				rowTiles[x] = TILE.WALL;
				continue;
			}
			if (ch === DOOR_TILE_CHAR) {
				if (!isOnEdge(x, y, w, h)) {
					throw new LevelParseError(
						`Door at (${x}, ${y}) in room "${id}" is not on a perimeter edge`,
						id,
					);
				}
				doors.push({ x, y, destRoomId: '', destX: -1, destY: -1 });
				continue;
			}
			if (ch === 'L') {
				if (spawn) {
					throw new LevelParseError(`Room "${id}" has more than one lobster spawn`, id);
				}
				spawn = { x, y };
				continue;
			}
			if (ch === 'F') {
				if (finish) {
					throw new LevelParseError(`Room "${id}" has more than one finish flag`, id);
				}
				finish = { x, y };
				continue;
			}
			if (ch === 'C') {
				cheeseTiles.push({ x, y });
				continue;
			}
			if (ch === 'R') {
				rockTiles.push({ x, y });
				continue;
			}
			const patrol = PATROL_LETTERS[ch];
			if (patrol) {
				patrols.push({ type: patrol, x, y });
				continue;
			}
			throw new LevelParseError(
				`Unknown character "${ch}" at (${x},${y}) in room "${id}"`,
				id,
			);
		}
	}

	return { id, mapX, mapY, w, h, tiles, spawn, finish, doors, patrols, cheeseTiles, rockTiles };
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 */
function isOnEdge(x, y, w, h) {
	return x === 0 || x === w - 1 || y === 0 || y === h - 1;
}

/**
 * @param {ParsedRoom} room
 * @param {DoorInstance} door
 * @returns {Edge}
 */
function edgeOf(room, door) {
	if (door.x === room.w - 1) return 'right';
	if (door.x === 0) return 'left';
	if (door.y === room.h - 1) return 'down';
	if (door.y === 0) return 'up';
	throw new LevelParseError(
		`Door at (${door.x}, ${door.y}) in room "${room.id}" is not on an edge`,
		room.id,
	);
}

/** @param {Edge} e @returns {Edge} */
function oppositeEdge(e) {
	return e === 'left' ? 'right' : e === 'right' ? 'left' : e === 'up' ? 'down' : 'up';
}

/**
 * For each door in each room, look up the super-map neighbor on its edge,
 * find the matching door in the neighbor at the same cross-axis position,
 * and pair them.
 *
 * @param {Record<string, ParsedRoom>} rooms
 * @param {Map<string, Partial<Record<Edge, string>>>} adjacency
 */
function pairDoors(rooms, adjacency) {
	for (const room of Object.values(rooms)) {
		for (const door of room.doors) {
			const edge = edgeOf(room, door);
			const neighborId = adjacency.get(room.id)?.[edge];
			if (!neighborId) {
				throw new LevelParseError(
					`Door at (${door.x}, ${door.y}) on ${edge} edge of room "${room.id}" has no map neighbor on that side`,
					room.id,
				);
			}
			const neighbor = rooms[neighborId];
			if (!neighbor) {
				throw new LevelParseError(
					`Door points to map neighbor "${neighborId}" but that room has no grid block`,
					room.id,
				);
			}
			const opp = oppositeEdge(edge);
			const horizontal = edge === 'left' || edge === 'right';
			const matches = neighbor.doors.filter((d) => {
				if (edgeOf(neighbor, d) !== opp) return false;
				return horizontal ? d.y === door.y : d.x === door.x;
			});
			if (matches.length === 0) {
				const axis = horizontal ? `y=${door.y}` : `x=${door.x}`;
				throw new LevelParseError(
					`Door at (${door.x}, ${door.y}) on ${edge} edge of room "${room.id}" has no matching door at ${axis} on ${opp} edge of room "${neighborId}"`,
					room.id,
				);
			}
			const match = matches[0];
			if (!match) continue;
			door.destRoomId = neighborId;
			door.destX = match.x;
			door.destY = match.y;
		}
	}
}

/**
 * @param {Record<string, ParsedRoom>} rooms
 * @returns {string}
 */
function findStartRoom(rooms) {
	for (const room of Object.values(rooms)) {
		if (room.spawn) return room.id;
	}
	throw new LevelParseError('No room contains an "L" (lobster spawn)');
}

/**
 * Cross-room validation pass.
 *
 * @param {Level} level
 */
function validateLevel(level) {
	let totalSpawns = 0;
	let totalFinishes = 0;

	for (const room of Object.values(level.rooms)) {
		if (room.spawn) totalSpawns += 1;
		if (room.finish) totalFinishes += 1;

		// Patrols must not stand on disallowed tiles. Per master spec § Patrol
		// AI: not on cheese, finish, spawn, doors, rocks, or each other.
		const blocked = new Set();
		for (const c of room.cheeseTiles) blocked.add(`${c.x},${c.y}`);
		if (room.spawn) blocked.add(`${room.spawn.x},${room.spawn.y}`);
		if (room.finish) blocked.add(`${room.finish.x},${room.finish.y}`);
		for (const d of room.doors) blocked.add(`${d.x},${d.y}`);
		for (const r of room.rockTiles) blocked.add(`${r.x},${r.y}`);
		const seenPatrol = new Set();
		for (const p of room.patrols) {
			const key = `${p.x},${p.y}`;
			if (blocked.has(key)) {
				throw new LevelParseError(
					`Patrol at (${p.x},${p.y}) in room "${room.id}" overlaps a cheese/finish/spawn/door/rock`,
					room.id,
				);
			}
			if (seenPatrol.has(key)) {
				throw new LevelParseError(
					`Two patrols overlap at (${p.x},${p.y}) in room "${room.id}"`,
					room.id,
				);
			}
			seenPatrol.add(key);
		}
	}

	if (totalSpawns !== 1) {
		throw new LevelParseError(`Level must have exactly 1 spawn (found ${totalSpawns})`);
	}
	if (totalFinishes !== 1) {
		throw new LevelParseError(`Level must have exactly 1 finish (found ${totalFinishes})`);
	}
}
