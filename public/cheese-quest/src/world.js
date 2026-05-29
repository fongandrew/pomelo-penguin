/**
 * World module — owns state shape, the active level, and the active room.
 * Phase 4: multi-room with file-loaded levels and door transitions. A fallback
 * one-room level keeps Phase 2/3 tests valid when no level is supplied.
 */

export const TILE_SIZE = 64;
export const GRID_W = 10;
export const GRID_H = 10;

export const TILE = /** @type {const} */ ({
	OPEN: 0,
	WALL: 1,
});

/** @typedef {0 | 1} TileType */
/** @typedef {'up' | 'down' | 'left' | 'right'} Direction */
/** @typedef {{ x: number, y: number }} TileCoord */
/** @typedef {'jellyfish' | 'shark' | 'octopus'} PatrolType */
/** @typedef {'seaweed' | 'shipwreck' | 'coral'} Theme */

/**
 * @typedef {object} DoorInstance
 * @property {number} x
 * @property {number} y
 * @property {string} destRoomId
 * @property {number} destX  Tile coord where the lobster lands in the destination room.
 * @property {number} destY
 */

/**
 * @typedef {object} Patrol
 * @property {PatrolType} type
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {object} ParsedRoom
 * @property {string} id  Single-character ID matching its cell in the level's super-map.
 * @property {number} mapX  Column on the level's super-map grid. Used by the minimap to lay rooms out.
 * @property {number} mapY  Row on the level's super-map grid.
 * @property {number} w
 * @property {number} h
 * @property {TileType[][]} tiles  Just OPEN | WALL — overlays (doors, cheese, etc.) live in their own lists.
 * @property {TileCoord | null} spawn
 * @property {TileCoord | null} finish
 * @property {DoorInstance[]} doors  Auto-paired by edge + cross-axis position with the super-map neighbor.
 * @property {Patrol[]} patrols
 * @property {TileCoord[]} cheeseTiles
 * @property {TileCoord[]} rockTiles
 */

/**
 * @typedef {object} Level
 * @property {number} levelN  1, 2, 3 — or 0 for the fallback.
 * @property {string} name
 * @property {Theme} theme
 * @property {string} startRoomId
 * @property {Record<string, ParsedRoom>} rooms
 */

/**
 * @typedef {object} Lobster
 * @property {number} tileX
 * @property {number} tileY
 * @property {Direction} facing
 * @property {number} visualX
 * @property {number} visualY
 * @property {boolean} sliding
 * @property {boolean} continuous
 * @property {number} slideStart
 * @property {number} slideDurationMs
 * @property {number} slideFromX
 * @property {number} slideFromY
 * @property {boolean} justTransitioned  True for one cycle after a door transition; suppresses auto-bounce on slide-complete.
 * @property {number} hearts
 * @property {number} maxHearts          Pool size; grows up to 10 via heart pickups. Persists across levels.
 * @property {boolean} carryingRock      Phase 7 reads + writes; cleared on level transition.
 * @property {number} attackBurstUntil   performance.now() until which the 💥 burst renders.
 * @property {number} attackCooldownUntil performance.now() until which a new attack is suppressed.
 * @property {number} invulnUntil        performance.now() until which damage is ignored.
 * @property {number} lastHitAt          performance.now() of the most recent damage event — used to drive the screen flash. 0 = never hit.
 * @property {number} knockbackUntil     performance.now() until which input is gated and slide-complete chain is suppressed (covers the knockback animation).
 * @property {boolean} lastSlideWasKnockback  Set true when applyKnockback starts a slide; updateSlide reads + clears it on slide-complete to skip pickups/door/chain handling that would otherwise fire on the recoil tile.
 */

/**
 * @typedef {object} DyingEnemy
 * @property {PatrolType} type
 * @property {number} tileX  Tile where it died (animation anchors here).
 * @property {number} tileY
 * @property {number} killedAt  performance.now()
 */

/**
 * @typedef {object} Enemy
 * @property {PatrolType} type
 * @property {number} patrolIdx  Index into the room's `patrols` array — used as the defeated-set key.
 * @property {number} tileX
 * @property {number} tileY
 * @property {number} visualX
 * @property {number} visualY
 * @property {number} fromX
 * @property {number} fromY
 * @property {number} moveStart
 * @property {-1 | 0 | 1} dirDx
 * @property {-1 | 0 | 1} dirDy
 * @property {number} cadence  Ticks per move.
 */

/**
 * @typedef {object} Projectile
 * @property {number} spawnedAt  performance.now() when thrown.
 * @property {number} spawnX     Tile coord of the projectile's initial position (lobster + facing).
 * @property {number} spawnY
 * @property {Direction} facing
 * @property {number} tilesChecked  Highest tile index whose collision has already been resolved (-1 = none yet).
 */

/**
 * @typedef {object} LevelLoadError
 * @property {string} message
 * @property {string | null} roomId  The offending room, when known.
 */

/**
 * @typedef {object} State
 * @property {number} tickCount
 * @property {number} tickMs
 * @property {number} tapThresholdMs
 * @property {boolean} paused
 * @property {Level} level
 * @property {string} currentRoomId
 * @property {ParsedRoom} currentRoom
 * @property {Lobster} lobster
 * @property {Set<string>} collectedCheese  Keyed `<roomId>:<x>:<y>`. Cleared by loadLevel.
 * @property {Set<string>} defeatedEnemies  Keyed `<roomId>:<patrolIndex>`. Cleared by loadLevel.
 * @property {Set<string>} consumedRocks    Keyed `<roomId>:<x>:<y>`. Cleared by loadLevel.
 * @property {Set<string>} heartDrops       Keyed `<roomId>:<x>:<y>`. Persists across room re-entries within a level.
 * @property {Enemy[]} activeEnemies        Live enemy instances for the CURRENT room only. Re-derived on room entry.
 * @property {DyingEnemy[]} dyingEnemies    Defeated enemies still mid-death-animation. Cleared on room/level transition.
 * @property {number} dyingDurationMs       How long the bounce-up + fall-off animation lasts (default 600).
 * @property {Projectile[]} projectiles     Rocks in flight. Cleared on room and level transitions.
 * @property {Set<string>} visitedRooms  Room IDs the player has entered this level. Re-keyed by `applyLevel`. Persisted in the per-level save so the minimap survives reloads.
 * @property {Map<string, number>} inkTiles  Keyed `<roomId>:<x>:<y>`, value = expiresAt timestamp. Cleared on room/level transitions.
 * @property {number} inkRadius              Chebyshev radius of the ink cloud around an octopus (default 1 → 3×3).
 * @property {number} inkDurationMs          How long ink persists (default 3000).
 * @property {number} inkTriggerChebyshev    Lobster–octopus Chebyshev distance that triggers ink (default 2).
 * @property {number} heartDropProbability  P(heart drops on melee kill). Default 0.25.
 * @property {() => number} rng             Hookable RNG (default Math.random) for deterministic heart-drop tests.
 * @property {boolean} levelComplete
 * @property {boolean} gameComplete
 * @property {(() => void) | null} onFlagReached
 * @property {(() => void) | null} onSave              Auto-save hook — called after cheese pickup, room transition, level transition, dialogue dismiss. Set by main.js once a profile is active.
 * @property {(() => void) | null} onRespawn           Respawn hook — fired by dismissDialogue when `pendingRespawn` is set, so combat.js can sequence the respawn AFTER the death dialogue closes.
 * @property {boolean} pendingRespawn                  True between hearts-hit-0 and dialogue dismissal. Gates the respawn so the player has time to read Bousey's nudge.
 * @property {DialogueState} dialogue          Active overlay state. `active=false` when no dialogue is showing.
 * @property {Map<string, DialogueEntry>} dialogueDb  Parsed dialogue.txt — keyed by trigger.
 * @property {Map<string, number>} dialogueCounters    How many times each trigger has fired — used to round-robin variants.
 * @property {DialogueFlags} flags             Per-profile (Phase 11) sticky flags like `intro_seen`.
 * @property {number | null} pausedAt          When state.paused became true; used to shift timestamps on resume.
 * @property {LevelLoadError | null} error
 */

/**
 * @typedef {object} DialogueEntry
 * @property {string} name             Speaker label (e.g. 'bousey').
 * @property {string} portrait         Emoji or sprite key.
 * @property {string[][]} variants     Each variant is an array of chunks.
 *   Multiple variants get cycled round-robin per trigger so a repeated
 *   trigger (e.g. cheese pickup) doesn't say the same thing every time.
 */

/**
 * @typedef {object} DialogueState
 * @property {boolean} active
 * @property {string | null} triggerKey
 * @property {string | null} name
 * @property {string | null} portrait
 * @property {string[]} lines
 * @property {number} chunkIndex
 */

/**
 * @typedef {object} DialogueFlags
 * @property {boolean} intro_seen
 * @property {boolean} first_rock_seen
 */

/** @type {Record<Direction, { dx: -1 | 0 | 1, dy: -1 | 0 | 1 }>} */
export const DIR_VECTOR = {
	up: { dx: 0, dy: -1 },
	down: { dx: 0, dy: 1 },
	left: { dx: -1, dy: 0 },
	right: { dx: 1, dy: 0 },
};

// Phase 2/3 fallback room — a 10×10 with perimeter walls and an inner block at
// (4,4)–(5,5). Existing tests assume this geometry; preserve it.
/** @type {ParsedRoom} */
const FALLBACK_ROOM = {
	id: 'start',
	mapX: 0,
	mapY: 0,
	w: GRID_W,
	h: GRID_H,
	tiles: [
		[1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
		[1, 0, 0, 0, 0, 0, 0, 0, 0, 1],
		[1, 0, 0, 0, 0, 0, 0, 0, 0, 1],
		[1, 0, 0, 0, 0, 0, 0, 0, 0, 1],
		[1, 0, 0, 0, 1, 1, 0, 0, 0, 1],
		[1, 0, 0, 0, 1, 1, 0, 0, 0, 1],
		[1, 0, 0, 0, 0, 0, 0, 0, 0, 1],
		[1, 0, 0, 0, 0, 0, 0, 0, 0, 1],
		[1, 0, 0, 0, 0, 0, 0, 0, 0, 1],
		[1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
	],
	spawn: { x: 1, y: 1 },
	finish: null,
	doors: [],
	patrols: [],
	cheeseTiles: [],
	rockTiles: [],
};

/** @type {Level} */
const FALLBACK_LEVEL = {
	levelN: 0,
	name: 'Fallback',
	theme: 'seaweed',
	startRoomId: 'start',
	rooms: { start: FALLBACK_ROOM },
};

const DEFAULT_MAX_HEARTS = 3;

/**
 * @param {Level} [level]  Optional. Defaults to the fallback (Phase 2/3 tests).
 * @returns {State}
 */
export function createInitialState(level = FALLBACK_LEVEL) {
	const room = level.rooms[level.startRoomId];
	if (!room) {
		throw new Error(`Level "${level.name}" has no startRoomId "${level.startRoomId}"`);
	}
	const spawn = room.spawn ?? { x: 1, y: 1 };
	/** @type {State} */
	const state = {
		tickCount: 0,
		tickMs: 200,
		tapThresholdMs: 80,
		paused: false,
		level,
		currentRoomId: level.startRoomId,
		currentRoom: room,
		lobster: {
			tileX: spawn.x,
			tileY: spawn.y,
			facing: 'right',
			visualX: spawn.x,
			visualY: spawn.y,
			sliding: false,
			continuous: false,
			slideStart: 0,
			slideDurationMs: 200,
			slideFromX: spawn.x,
			slideFromY: spawn.y,
			justTransitioned: false,
			hearts: DEFAULT_MAX_HEARTS,
			maxHearts: DEFAULT_MAX_HEARTS,
			carryingRock: false,
			attackBurstUntil: 0,
			attackCooldownUntil: 0,
			invulnUntil: 0,
			lastHitAt: 0,
			knockbackUntil: 0,
			lastSlideWasKnockback: false,
		},
		collectedCheese: new Set(),
		defeatedEnemies: new Set(),
		consumedRocks: new Set(),
		heartDrops: new Set(),
		visitedRooms: new Set([level.startRoomId]),
		activeEnemies: [],
		dyingEnemies: [],
		dyingDurationMs: 600,
		projectiles: [],
		inkTiles: new Map(),
		inkRadius: 1,
		inkDurationMs: 3000,
		inkTriggerChebyshev: 2,
		heartDropProbability: 0.25,
		rng: Math.random,
		levelComplete: false,
		gameComplete: false,
		onFlagReached: null,
		onSave: null,
		onRespawn: null,
		pendingRespawn: false,
		dialogue: emptyDialogue(),
		dialogueDb: new Map(),
		dialogueCounters: new Map(),
		flags: { intro_seen: false, first_rock_seen: false },
		pausedAt: null,
		error: null,
	};
	return state;
}

/** @returns {DialogueState} */
export function emptyDialogue() {
	return {
		active: false,
		triggerKey: null,
		name: null,
		portrait: null,
		lines: [],
		chunkIndex: 0,
	};
}

/**
 * Swap in a new level, reset per-level state, place the lobster at the new
 * spawn. Does NOT reset the max-hearts pool — that's a "permanent" gain.
 * Carrying a rock does NOT survive a level transition.
 *
 * @param {State} state
 * @param {Level} level
 */
export function applyLevel(state, level) {
	const room = level.rooms[level.startRoomId];
	if (!room) {
		throw new Error(`Level "${level.name}" has no startRoomId "${level.startRoomId}"`);
	}
	const spawn = room.spawn ?? { x: 1, y: 1 };
	state.level = level;
	state.currentRoomId = level.startRoomId;
	state.currentRoom = room;
	state.collectedCheese = new Set();
	state.defeatedEnemies = new Set();
	state.consumedRocks = new Set();
	state.heartDrops = new Set();
	state.visitedRooms = new Set([level.startRoomId]);
	state.activeEnemies = []; // refreshed by enemies.refreshActiveEnemies after this call
	state.dyingEnemies = [];
	state.projectiles = [];
	state.inkTiles = new Map();
	const l = state.lobster;
	l.tileX = spawn.x;
	l.tileY = spawn.y;
	l.visualX = spawn.x;
	l.visualY = spawn.y;
	l.slideFromX = spawn.x;
	l.slideFromY = spawn.y;
	l.facing = 'right';
	l.sliding = false;
	l.continuous = false;
	l.justTransitioned = false;
	l.hearts = l.maxHearts; // refill to current pool size
	l.carryingRock = false; // dropped on level transition (master spec § Per-level state)
	l.attackBurstUntil = 0;
	l.attackCooldownUntil = 0;
	l.invulnUntil = 0;
	l.lastHitAt = 0;
	l.knockbackUntil = 0;
	l.lastSlideWasKnockback = false;
}

/**
 * @param {string} roomId
 * @param {number} x
 * @param {number} y
 * @returns {string}
 */
export function cheeseKey(roomId, x, y) {
	return `${roomId}:${x}:${y}`;
}

/**
 * Mark a cheese tile as collected. Idempotent — re-calling does nothing.
 * Returns whether a NEW collection happened (so callers can update HUD only
 * when something actually changed).
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export function collectCheeseAt(state, x, y) {
	const room = state.currentRoom;
	const isCheese = room.cheeseTiles.some((c) => c.x === x && c.y === y);
	if (!isCheese) return false;
	const key = cheeseKey(state.currentRoomId, x, y);
	if (state.collectedCheese.has(key)) return false;
	state.collectedCheese.add(key);
	return true;
}

/**
 * @param {State} state
 * @returns {number}
 */
export function cheeseRemainingInLevel(state) {
	let total = 0;
	for (const room of Object.values(state.level.rooms)) total += room.cheeseTiles.length;
	return total - state.collectedCheese.size;
}

/**
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export function isFinishAt(state, x, y) {
	const finish = state.currentRoom.finish;
	return !!finish && finish.x === x && finish.y === y;
}

/**
 * Walk-through wall test. Out-of-bounds reads as wall. Door tiles are NOT
 * walls (they're walkable) — door tiles are stored as OPEN in `tiles` with
 * the door entry held in `room.doors`.
 *
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export function isWallAt(state, x, y) {
	const room = state.currentRoom;
	if (x < 0 || y < 0 || x >= room.w || y >= room.h) return true;
	return room.tiles[y]?.[x] === TILE.WALL;
}

/**
 * Look up a door at `(x, y)` in the room. Returns null if not a door.
 *
 * @param {ParsedRoom} room
 * @param {number} x
 * @param {number} y
 * @returns {DoorInstance | null}
 */
export function doorAt(room, x, y) {
	for (const door of room.doors) {
		if (door.x === x && door.y === y) return door;
	}
	return null;
}

/**
 * Direction "through" a door — the unit vector pointing across the threshold.
 * Determined by which edge the door sits on.
 *
 * @param {ParsedRoom} room
 * @param {number} x
 * @param {number} y
 * @returns {Direction | null}
 */
export function doorThroughDir(room, x, y) {
	if (!doorAt(room, x, y)) return null;
	if (x === room.w - 1) return 'right';
	if (x === 0) return 'left';
	if (y === room.h - 1) return 'down';
	if (y === 0) return 'up';
	return null; // door not on edge — validator should reject this
}

/**
 * Switch to `roomId`, place lobster at `(entryX, entryY)`. Sets
 * `justTransitioned = true` so the slide-complete handler doesn't immediately
 * auto-bounce. Cleared when the lobster steps off the door.
 *
 * @param {State} state
 * @param {string} roomId
 * @param {number} entryX
 * @param {number} entryY
 */
export function enterRoom(state, roomId, entryX, entryY) {
	const room = state.level.rooms[roomId];
	if (!room) throw new Error(`enterRoom: no such room "${roomId}"`);
	state.currentRoomId = roomId;
	state.currentRoom = room;
	state.visitedRooms.add(roomId);
	state.projectiles = []; // in-flight rocks vanish at the room boundary (master spec)
	state.inkTiles = new Map(); // ink is room-scoped; the new room's octopuses re-emit by proximity
	state.dyingEnemies = []; // death animations don't bleed across rooms
	const l = state.lobster;
	l.tileX = entryX;
	l.tileY = entryY;
	l.visualX = entryX;
	l.visualY = entryY;
	l.slideFromX = entryX;
	l.slideFromY = entryY;
	l.sliding = false;
	l.continuous = false;
	l.justTransitioned = true;
}

/**
 * @param {string} roomId
 * @param {number} x
 * @param {number} y
 */
export function rockKey(roomId, x, y) {
	return `${roomId}:${x}:${y}`;
}

/**
 * @param {string} roomId
 * @param {number} patrolIdx
 */
export function defeatedEnemyKey(roomId, patrolIdx) {
	return `${roomId}:${patrolIdx}`;
}

/**
 * @param {string} roomId
 * @param {number} x
 * @param {number} y
 */
export function inkKey(roomId, x, y) {
	return `${roomId}:${x}:${y}`;
}
