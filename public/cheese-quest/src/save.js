/**
 * Save module — single source of truth for the localStorage schema.
 *
 * Schema (single key, `cheeseQuest:v1`):
 *
 *   {
 *     lastUsedProfileId: string | null,
 *     profiles: { [id]: Profile }
 *   }
 *
 * Resilience: per-level entries (cheese, rocks, hearts, defeated enemies) are
 * stored as positional records keyed by `(roomId, x, y)` or `(roomId, x, y,
 * type)`. On load, entries that no longer match the current level's geometry
 * are silently ignored — moving a cheese around in a level file might cost the
 * player a single re-collection rather than invalidating their entire save.
 * `currentRoomId` and `currentRoomEntry` are validated; bad coords fall back
 * to the start room's spawn. The intent: worst case is the player has to
 * restart a level, never the whole game.
 */

import { defeatedEnemyKey, doorAt, isWallAt, rockKey } from './world.js';

/** @typedef {import('./world.js').State} State */
/** @typedef {import('./world.js').Level} Level */
/** @typedef {import('./world.js').PatrolType} PatrolType */
/** @typedef {import('./world.js').ParsedRoom} ParsedRoom */

const SAVE_KEY = 'cheeseQuest:v1';
const LEGACY_KEYS = /** @type {const} */ (['intro_seen', 'first_rock_seen']);

const HEARTS_DEFAULT = 3;
const HEARTS_CAP = 10;

/**
 * @typedef {object} ItemRecord
 * @property {string} roomId
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {object} EnemyRecord
 * @property {string} roomId
 * @property {number} x
 * @property {number} y
 * @property {PatrolType} type
 */

/**
 * @typedef {object} PerLevelSave
 * @property {ItemRecord[]} collectedCheese
 * @property {EnemyRecord[]} defeatedEnemies
 * @property {ItemRecord[]} consumedRocks
 * @property {ItemRecord[]} uncollectedHearts
 * @property {string[]} visitedRooms     Room IDs the player has set foot in. Drives the minimap reveal.
 */

/**
 * @typedef {object} Profile
 * @property {string} id
 * @property {string} name              Auto-generated "Save N" by default.
 * @property {number} createdAt
 * @property {number} updatedAt         Last save time — drives the "Last played X ago" label.
 * @property {1 | 2 | 3 | 'completed'} currentLevel
 * @property {1 | 2 | 3} highestLevelReached  Furthest level the player has unlocked. Caps the in-game level picker so kids can only revisit levels they've actually played. On legacy profiles missing this field, callers fall back to currentLevel via `effectiveHighestLevel`.
 * @property {string | null} currentRoomId
 * @property {{ x: number, y: number } | null} currentRoomEntry
 * @property {{ current: number, pool: number }} hearts
 * @property {boolean} carryingRock
 * @property {Record<string, PerLevelSave>} perLevel  Keyed by level number as string.
 * @property {{ intro_seen: boolean, first_rock_seen: boolean }} flags
 * @property {boolean} completed
 */

/**
 * @typedef {object} SaveBlob
 * @property {string | null} lastUsedProfileId
 * @property {Record<string, Profile>} profiles
 */

/** @returns {SaveBlob} */
function emptyBlob() {
	return { lastUsedProfileId: null, profiles: {} };
}

/** @returns {PerLevelSave} */
function emptyPerLevel() {
	return {
		collectedCheese: [],
		defeatedEnemies: [],
		consumedRocks: [],
		uncollectedHearts: [],
		visitedRooms: [],
	};
}

/**
 * Load the entire save blob, applying any one-shot migration of legacy bare
 * localStorage keys. Returns an empty blob on parse failure (defensive — a
 * corrupted store shouldn't brick the game).
 *
 * @returns {SaveBlob}
 */
export function loadAll() {
	let blob = emptyBlob();
	const raw = safeGetItem(SAVE_KEY);
	if (raw) {
		try {
			const parsed = JSON.parse(raw);
			blob = sanitizeBlob(parsed);
		} catch {
			blob = emptyBlob();
		}
	}
	const migrated = migrateLegacyFlags(blob);
	if (migrated) writeBlob(blob);
	return blob;
}

/**
 * Persist a single profile (and `lastUsedProfileId` if changed).
 *
 * @param {SaveBlob} blob
 * @param {Profile} profile
 */
export function saveProfile(blob, profile) {
	blob.profiles[profile.id] = profile;
	writeBlob(blob);
}

/**
 * @param {SaveBlob} blob
 * @param {string} id
 */
export function deleteProfile(blob, id) {
	delete blob.profiles[id];
	if (blob.lastUsedProfileId === id) {
		const remaining = Object.keys(blob.profiles);
		blob.lastUsedProfileId = remaining[0] ?? null;
	}
	writeBlob(blob);
}

/**
 * @param {SaveBlob} blob
 * @param {string | null} id
 */
export function setLastUsed(blob, id) {
	blob.lastUsedProfileId = id;
	writeBlob(blob);
}

/**
 * @param {SaveBlob} blob
 * @param {string} [name]  Defaults to the next free "Save N" slot.
 * @returns {Profile}
 */
export function createProfile(blob, name) {
	const id = generateProfileId();
	const now = Date.now();
	/** @type {Profile} */
	const profile = {
		id,
		name: (name ?? '').trim() || nextSaveName(blob),
		createdAt: now,
		updatedAt: now,
		currentLevel: 1,
		highestLevelReached: 1,
		currentRoomId: null,
		currentRoomEntry: null,
		hearts: { current: HEARTS_DEFAULT, pool: HEARTS_DEFAULT },
		carryingRock: false,
		perLevel: {},
		flags: { intro_seen: false, first_rock_seen: false },
		completed: false,
	};
	blob.profiles[id] = profile;
	blob.lastUsedProfileId = id;
	writeBlob(blob);
	return profile;
}

/**
 * Return the profile's `highestLevelReached`, falling back to its current
 * level when the field is missing (older saves that predate this column).
 * Always returns 1, 2, or 3 — `'completed'` snaps up to 3 since beating the
 * game implies all levels were reached.
 *
 * @param {Profile} profile
 * @returns {1 | 2 | 3}
 */
export function effectiveHighestLevel(profile) {
	const stored = profile.highestLevelReached;
	if (stored === 1 || stored === 2 || stored === 3) return stored;
	if (profile.completed || profile.currentLevel === 'completed') return 3;
	const current = profile.currentLevel;
	if (current === 1 || current === 2 || current === 3) return current;
	return 1;
}

/**
 * Generate the next free "Save N" name — the smallest positive integer that
 * isn't already used by an existing profile (handles deletes leaving holes).
 * Profiles renamed by the user keep their custom names; this only picks the
 * default for fresh profiles.
 *
 * @param {SaveBlob} blob
 */
export function nextSaveName(blob) {
	const used = new Set();
	for (const p of Object.values(blob.profiles)) {
		const m = /^Save (\d+)$/.exec(p.name);
		if (m && m[1]) used.add(parseInt(m[1], 10));
	}
	let n = 1;
	while (used.has(n)) n += 1;
	return `Save ${n}`;
}

/**
 * Wipe a profile's progress while keeping its id and name.
 *
 * @param {SaveBlob} blob
 * @param {string} id
 */
export function resetProfile(blob, id) {
	const existing = blob.profiles[id];
	if (!existing) return;
	/** @type {Profile} */
	const reset = {
		id: existing.id,
		name: existing.name,
		createdAt: existing.createdAt,
		updatedAt: Date.now(),
		currentLevel: 1,
		highestLevelReached: 1,
		currentRoomId: null,
		currentRoomEntry: null,
		hearts: { current: HEARTS_DEFAULT, pool: HEARTS_DEFAULT },
		carryingRock: false,
		perLevel: {},
		flags: { intro_seen: false, first_rock_seen: false },
		completed: false,
	};
	blob.profiles[id] = reset;
	writeBlob(blob);
}

/**
 * Capture the live game state into a profile object — does NOT persist on its
 * own. Caller composes with `saveProfile`.
 *
 * @param {Profile} profile
 * @param {State} state
 */
export function captureProfileFromState(profile, state) {
	const levelN = state.level.levelN;
	if (levelN === 1 || levelN === 2 || levelN === 3) {
		profile.currentLevel = state.gameComplete ? 'completed' : levelN;
		profile.perLevel[String(levelN)] = capturePerLevel(state);
		// Highest-reached only ratchets upward — visiting an earlier level via
		// the picker shouldn't shrink the unlock list.
		const prev = effectiveHighestLevel(profile);
		const next = state.gameComplete ? 3 : Math.max(prev, levelN);
		profile.highestLevelReached = /** @type {1 | 2 | 3} */ (next);
	} else if (state.gameComplete) {
		profile.currentLevel = 'completed';
		profile.highestLevelReached = 3;
	}

	profile.currentRoomId = state.currentRoomId;
	profile.currentRoomEntry = { x: state.lobster.tileX, y: state.lobster.tileY };
	profile.hearts = {
		current: state.lobster.hearts,
		pool: state.lobster.maxHearts,
	};
	profile.carryingRock = state.lobster.carryingRock;
	profile.flags = {
		intro_seen: state.flags.intro_seen,
		first_rock_seen: state.flags.first_rock_seen,
	};
	profile.completed = state.gameComplete;
	profile.updatedAt = Date.now();
}

/**
 * Hydrate `state` from a profile, given that `state.level` is already loaded
 * to `profile.currentLevel`. Resilient to mismatches between saved data and
 * the current level — invalid entries are dropped silently.
 *
 * Per master spec: lobster always lands on an entry door (or spawn) — sub-
 * room position is not serialized. Here we use the saved `currentRoomEntry`
 * if it falls on a door OR the room's spawn; otherwise fall back to the room
 * spawn or any door, and finally to start-room spawn.
 *
 * @param {State} state
 * @param {Profile} profile
 */
export function applyProfileToState(state, profile) {
	const level = state.level;

	// Restore flags first — they're independent of level geometry.
	state.flags.intro_seen = !!profile.flags?.intro_seen;
	state.flags.first_rock_seen = !!profile.flags?.first_rock_seen;

	// Hearts: clamp into a sane range. Pool can grow up to 10 across the run.
	const pool = clamp(profile.hearts?.pool ?? HEARTS_DEFAULT, HEARTS_DEFAULT, HEARTS_CAP);
	const current = clamp(profile.hearts?.current ?? pool, 0, pool);
	state.lobster.maxHearts = pool;
	state.lobster.hearts = current === 0 ? pool : current; // never spawn dead

	// Per-level state (cheese, rocks, hearts, defeated enemies).
	const perLevel = profile.perLevel?.[String(level.levelN)];
	if (perLevel) {
		applyPerLevel(state, perLevel);
	}

	// Carrying-rock: only meaningful if we restored mid-level.
	state.lobster.carryingRock = !!profile.carryingRock;

	// Place lobster: prefer the saved room/entry, fall back through doors,
	// spawn, start-room spawn.
	placeLobster(state, profile);

	// Whatever room we landed in (saved entry or fallback) counts as visited so
	// the minimap reflects "where you are right now."
	state.visitedRooms.add(state.currentRoomId);
}

/**
 * @param {State} state
 * @param {Profile} profile
 */
function placeLobster(state, profile) {
	const level = state.level;
	const roomId =
		profile.currentRoomId && level.rooms[profile.currentRoomId]
			? profile.currentRoomId
			: level.startRoomId;
	const room = level.rooms[roomId];
	if (!room) return;
	state.currentRoomId = roomId;
	state.currentRoom = room;

	// Priority: saved entry tile (if it lands on a real door or the room's
	// spawn) → room's own spawn → any door → fallback (1,1). Fresh profiles have
	// no entry, so they boot into the level spawn — matching pre-Phase-11
	// behavior. Mid-run reloads land on the saved entry, which is set whenever
	// we transition rooms or save mid-room.
	const entry = profile.currentRoomEntry;
	const candidates = [];
	if (entry && (doorAt(room, entry.x, entry.y) || sameAs(room.spawn, entry))) {
		candidates.push(entry);
	}
	if (room.spawn) candidates.push(room.spawn);
	for (const d of room.doors) candidates.push({ x: d.x, y: d.y });
	if (entry) candidates.push(entry); // last-resort: place where saved even if odd
	candidates.push({ x: 1, y: 1 });

	const placement = candidates.find((c) => isPlaceable(state, room, c.x, c.y)) ?? { x: 1, y: 1 };

	const l = state.lobster;
	l.tileX = placement.x;
	l.tileY = placement.y;
	l.visualX = placement.x;
	l.visualY = placement.y;
	l.slideFromX = placement.x;
	l.slideFromY = placement.y;
	l.facing = 'right';
	l.sliding = false;
	l.continuous = false;
	// If we landed on a door, suppress the auto-bounce that updateSlide would
	// fire if a held key happens to immediately push us.
	l.justTransitioned = !!doorAt(room, placement.x, placement.y);
	l.attackBurstUntil = 0;
	l.attackCooldownUntil = 0;
	l.invulnUntil = 0;
	l.lastHitAt = 0;
	l.knockbackUntil = 0;
	l.lastSlideWasKnockback = false;
}

/**
 * @param {{ x: number, y: number } | null} a
 * @param {{ x: number, y: number }} b
 */
function sameAs(a, b) {
	return !!a && a.x === b.x && a.y === b.y;
}

/**
 * @param {State} state
 * @param {ParsedRoom} room
 * @param {number} x
 * @param {number} y
 */
function isPlaceable(state, room, x, y) {
	if (x < 0 || y < 0 || x >= room.w || y >= room.h) return false;
	const prev = state.currentRoom;
	state.currentRoom = room;
	const wall = isWallAt(state, x, y);
	state.currentRoom = prev;
	return !wall;
}

/**
 * @param {State} state
 * @returns {PerLevelSave}
 */
function capturePerLevel(state) {
	const cheese = setToItems(state.collectedCheese);
	const rocks = setToItems(state.consumedRocks);
	const hearts = setToItems(state.heartDrops);

	/** @type {EnemyRecord[]} */
	const defeated = [];
	for (const key of state.defeatedEnemies) {
		const parsed = parseEnemyKey(key, state.level);
		if (parsed) defeated.push(parsed);
	}

	return {
		collectedCheese: cheese,
		defeatedEnemies: defeated,
		consumedRocks: rocks,
		uncollectedHearts: hearts,
		visitedRooms: Array.from(state.visitedRooms),
	};
}

/**
 * @param {State} state
 * @param {PerLevelSave} per
 */
function applyPerLevel(state, per) {
	const level = state.level;

	state.collectedCheese = new Set();
	for (const c of per.collectedCheese ?? []) {
		const room = level.rooms[c.roomId];
		if (!room) continue;
		if (!room.cheeseTiles.some((t) => t.x === c.x && t.y === c.y)) continue;
		state.collectedCheese.add(`${c.roomId}:${c.x}:${c.y}`);
	}

	state.consumedRocks = new Set();
	for (const r of per.consumedRocks ?? []) {
		const room = level.rooms[r.roomId];
		if (!room) continue;
		if (!room.rockTiles.some((t) => t.x === r.x && t.y === r.y)) continue;
		state.consumedRocks.add(rockKey(r.roomId, r.x, r.y));
	}

	state.heartDrops = new Set();
	for (const h of per.uncollectedHearts ?? []) {
		const room = level.rooms[h.roomId];
		if (!room) continue;
		if (h.x < 0 || h.y < 0 || h.x >= room.w || h.y >= room.h) continue;
		state.heartDrops.add(`${h.roomId}:${h.x}:${h.y}`);
	}

	state.defeatedEnemies = new Set();
	for (const e of per.defeatedEnemies ?? []) {
		const room = level.rooms[e.roomId];
		if (!room) continue;
		const idx = room.patrols.findIndex((p) => p.x === e.x && p.y === e.y && p.type === e.type);
		if (idx < 0) continue;
		state.defeatedEnemies.add(defeatedEnemyKey(e.roomId, idx));
	}

	const visited = new Set([level.startRoomId]);
	for (const id of per.visitedRooms ?? []) {
		if (level.rooms[id]) visited.add(id);
	}
	state.visitedRooms = visited;
}

/**
 * @param {Set<string>} set
 * @returns {ItemRecord[]}
 */
function setToItems(set) {
	/** @type {ItemRecord[]} */
	const out = [];
	for (const key of set) {
		const parsed = parseItemKey(key);
		if (parsed) out.push(parsed);
	}
	return out;
}

/**
 * @param {string} key  `<roomId>:<x>:<y>`
 * @returns {ItemRecord | null}
 */
function parseItemKey(key) {
	// Room IDs can contain colons in theory; split from the right to be safe.
	const lastColon = key.lastIndexOf(':');
	if (lastColon < 0) return null;
	const secondLast = key.lastIndexOf(':', lastColon - 1);
	if (secondLast < 0) return null;
	const roomId = key.slice(0, secondLast);
	const x = parseInt(key.slice(secondLast + 1, lastColon), 10);
	const y = parseInt(key.slice(lastColon + 1), 10);
	if (Number.isNaN(x) || Number.isNaN(y)) return null;
	return { roomId, x, y };
}

/**
 * @param {string} key  `<roomId>:<patrolIdx>`
 * @param {Level} level
 * @returns {EnemyRecord | null}
 */
function parseEnemyKey(key, level) {
	const lastColon = key.lastIndexOf(':');
	if (lastColon < 0) return null;
	const roomId = key.slice(0, lastColon);
	const idx = parseInt(key.slice(lastColon + 1), 10);
	if (Number.isNaN(idx)) return null;
	const room = level.rooms[roomId];
	if (!room) return null;
	const patrol = room.patrols[idx];
	if (!patrol) return null;
	return { roomId, x: patrol.x, y: patrol.y, type: patrol.type };
}

/**
 * Detect any pre-Phase-11 bare flag keys and fold them into a default profile,
 * then delete the bare keys. One-shot — re-running is a no-op once the keys
 * are gone. Returns true if any migration happened (so caller can persist).
 *
 * @param {SaveBlob} blob
 * @returns {boolean}
 */
function migrateLegacyFlags(blob) {
	/** @type {Partial<{ intro_seen: boolean, first_rock_seen: boolean }>} */
	const found = {};
	let any = false;
	for (const key of LEGACY_KEYS) {
		const raw = safeGetItem(key);
		if (raw === null) continue;
		any = true;
		found[key] = raw === 'true' || raw === '1';
		safeRemoveItem(key);
	}
	if (!any) return false;

	const targetId = blob.lastUsedProfileId ?? Object.keys(blob.profiles)[0];
	let profile = targetId ? blob.profiles[targetId] : undefined;
	if (!profile) {
		profile = createProfile(blob); // auto "Save 1"
	}
	profile.flags = {
		intro_seen: !!found.intro_seen,
		first_rock_seen: !!found.first_rock_seen,
	};
	return true;
}

/**
 * Validate + coerce an unknown blob into the SaveBlob shape. Discards anything
 * that doesn't fit so a hand-edited or stale store doesn't crash the game.
 *
 * @param {unknown} input
 * @returns {SaveBlob}
 */
function sanitizeBlob(input) {
	if (!input || typeof input !== 'object') return emptyBlob();
	const obj = /** @type {Record<string, unknown>} */ (input);
	const lastUsed = typeof obj['lastUsedProfileId'] === 'string' ? obj['lastUsedProfileId'] : null;
	/** @type {Record<string, Profile>} */
	const profiles = {};
	const rawProfiles = obj['profiles'];
	if (rawProfiles && typeof rawProfiles === 'object') {
		for (const [id, p] of Object.entries(rawProfiles)) {
			const sanitized = sanitizeProfile(id, p);
			if (sanitized) profiles[id] = sanitized;
		}
	}
	return {
		lastUsedProfileId: lastUsed && profiles[lastUsed] ? lastUsed : null,
		profiles,
	};
}

/**
 * @param {string} id
 * @param {unknown} input
 * @returns {Profile | null}
 */
function sanitizeProfile(id, input) {
	if (!input || typeof input !== 'object') return null;
	const obj = /** @type {Record<string, unknown>} */ (input);
	const name = typeof obj['name'] === 'string' && obj['name'] ? obj['name'] : 'Player';
	const createdAt = typeof obj['createdAt'] === 'number' ? obj['createdAt'] : Date.now();
	const updatedAt = typeof obj['updatedAt'] === 'number' ? obj['updatedAt'] : createdAt;
	const level = obj['currentLevel'];
	/** @type {1 | 2 | 3 | 'completed'} */
	const currentLevel =
		level === 1 || level === 2 || level === 3 || level === 'completed' ? level : 1;
	const completed = obj['completed'] === true;
	const highestRaw = obj['highestLevelReached'];
	/** @type {1 | 2 | 3} */
	let highestLevelReached;
	if (highestRaw === 1 || highestRaw === 2 || highestRaw === 3) {
		highestLevelReached = highestRaw;
	} else if (completed || currentLevel === 'completed') {
		highestLevelReached = 3;
	} else {
		highestLevelReached = currentLevel;
	}
	const currentRoomId = typeof obj['currentRoomId'] === 'string' ? obj['currentRoomId'] : null;
	const entryRaw = obj['currentRoomEntry'];
	/** @type {{ x: number, y: number } | null} */
	let currentRoomEntry = null;
	if (entryRaw && typeof entryRaw === 'object') {
		const er = /** @type {Record<string, unknown>} */ (entryRaw);
		if (typeof er['x'] === 'number' && typeof er['y'] === 'number') {
			currentRoomEntry = { x: er['x'], y: er['y'] };
		}
	}
	const heartsRaw = obj['hearts'];
	/** @type {{ current: number, pool: number }} */
	let hearts = { current: HEARTS_DEFAULT, pool: HEARTS_DEFAULT };
	if (heartsRaw && typeof heartsRaw === 'object') {
		const hr = /** @type {Record<string, unknown>} */ (heartsRaw);
		const pool = typeof hr['pool'] === 'number' ? hr['pool'] : HEARTS_DEFAULT;
		const cur = typeof hr['current'] === 'number' ? hr['current'] : pool;
		hearts = { current: cur, pool };
	}
	const carryingRock = obj['carryingRock'] === true;
	const flagsRaw = obj['flags'];
	/** @type {{ intro_seen: boolean, first_rock_seen: boolean }} */
	let flags = { intro_seen: false, first_rock_seen: false };
	if (flagsRaw && typeof flagsRaw === 'object') {
		const fr = /** @type {Record<string, unknown>} */ (flagsRaw);
		flags = {
			intro_seen: fr['intro_seen'] === true,
			first_rock_seen: fr['first_rock_seen'] === true,
		};
	}
	/** @type {Record<string, PerLevelSave>} */
	const perLevel = {};
	const perRaw = obj['perLevel'];
	if (perRaw && typeof perRaw === 'object') {
		for (const [k, v] of Object.entries(perRaw)) {
			perLevel[k] = sanitizePerLevel(v);
		}
	}
	return {
		id,
		name,
		createdAt,
		updatedAt,
		currentLevel,
		highestLevelReached,
		currentRoomId,
		currentRoomEntry,
		hearts,
		carryingRock,
		perLevel,
		flags,
		completed,
	};
}

/**
 * @param {unknown} input
 * @returns {PerLevelSave}
 */
function sanitizePerLevel(input) {
	const out = emptyPerLevel();
	if (!input || typeof input !== 'object') return out;
	const obj = /** @type {Record<string, unknown>} */ (input);
	if (Array.isArray(obj['collectedCheese']))
		out.collectedCheese = obj['collectedCheese'].filter(isItemRecord);
	if (Array.isArray(obj['consumedRocks']))
		out.consumedRocks = obj['consumedRocks'].filter(isItemRecord);
	if (Array.isArray(obj['uncollectedHearts']))
		out.uncollectedHearts = obj['uncollectedHearts'].filter(isItemRecord);
	if (Array.isArray(obj['defeatedEnemies']))
		out.defeatedEnemies = obj['defeatedEnemies'].filter(isEnemyRecord);
	if (Array.isArray(obj['visitedRooms']))
		out.visitedRooms = obj['visitedRooms'].filter((v) => typeof v === 'string');
	return out;
}

/**
 * @param {unknown} v
 * @returns {v is ItemRecord}
 */
function isItemRecord(v) {
	if (!v || typeof v !== 'object') return false;
	const o = /** @type {Record<string, unknown>} */ (v);
	return (
		typeof o['roomId'] === 'string' && typeof o['x'] === 'number' && typeof o['y'] === 'number'
	);
}

/**
 * @param {unknown} v
 * @returns {v is EnemyRecord}
 */
function isEnemyRecord(v) {
	if (!isItemRecord(v)) return false;
	const o = /** @type {Record<string, unknown>} */ (v);
	const t = o['type'];
	return t === 'jellyfish' || t === 'shark' || t === 'octopus';
}

/** @param {SaveBlob} blob */
function writeBlob(blob) {
	safeSetItem(SAVE_KEY, JSON.stringify(blob));
}

/**
 * @param {number} v
 * @param {number} lo
 * @param {number} hi
 */
function clamp(v, lo, hi) {
	if (v < lo) return lo;
	if (v > hi) return hi;
	return v;
}

function generateProfileId() {
	return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** @param {string} key */
function safeGetItem(key) {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

/**
 * @param {string} key
 * @param {string} value
 */
function safeSetItem(key, value) {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Quota exceeded or storage disabled — silently swallow; the player can
		// keep playing this session, just without persistence.
	}
}

/** @param {string} key */
function safeRemoveItem(key) {
	try {
		localStorage.removeItem(key);
	} catch {
		// noop
	}
}
