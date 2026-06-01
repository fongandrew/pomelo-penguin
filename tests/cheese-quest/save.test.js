import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeEach, describe, expect, it } from 'vitest';

import { parseLevel } from '../../public/cheese-quest/src/level.js';
import {
	applyProfileToState,
	captureProfileFromState,
	createProfile,
	deleteProfile,
	effectiveHighestLevel,
	loadAll,
	resetProfile,
	saveProfile,
} from '../../public/cheese-quest/src/save.js';
import { createInitialState, defeatedEnemyKey } from '../../public/cheese-quest/src/world.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tinyText = readFileSync(path.join(__dirname, '..', 'fixtures', 'level-tiny.txt'), 'utf8');

beforeEach(() => {
	localStorage.clear();
});

describe('loadAll', () => {
	it('returns an empty blob on a fresh store', () => {
		const blob = loadAll();
		expect(blob).toEqual({ lastUsedProfileId: null, profiles: {} });
	});

	it('round-trips a created profile', () => {
		const blob = loadAll();
		const profile = createProfile(blob, 'Cassie');
		profile.currentLevel = 2;
		profile.currentRoomId = 'GG';
		profile.hearts = { current: 2, pool: 4 };
		saveProfile(blob, profile);

		const reloaded = loadAll();
		expect(reloaded.lastUsedProfileId).toBe(profile.id);
		const round = reloaded.profiles[profile.id];
		expect(round?.name).toBe('Cassie');
		expect(round?.currentLevel).toBe(2);
		expect(round?.currentRoomId).toBe('GG');
		expect(round?.hearts).toEqual({ current: 2, pool: 4 });
	});

	it('recovers from a corrupted blob', () => {
		localStorage.setItem('cheeseQuest:v1', '{not valid json');
		const blob = loadAll();
		expect(blob).toEqual({ lastUsedProfileId: null, profiles: {} });
	});
});

describe('saveProfile / deleteProfile isolation', () => {
	it('saving one profile does not clobber a sibling', () => {
		const blob = loadAll();
		const a = createProfile(blob, 'Alpha');
		const b = createProfile(blob, 'Beta');
		a.currentLevel = 3;
		saveProfile(blob, a);

		const reloaded = loadAll();
		expect(reloaded.profiles[a.id]?.currentLevel).toBe(3);
		expect(reloaded.profiles[b.id]?.name).toBe('Beta');
	});

	it('deleteProfile removes the profile and clears lastUsed if it pointed there', () => {
		const blob = loadAll();
		const a = createProfile(blob, 'Alpha');
		const b = createProfile(blob, 'Beta');
		// b is most recently created → lastUsed.
		expect(blob.lastUsedProfileId).toBe(b.id);

		deleteProfile(blob, b.id);
		const reloaded = loadAll();
		expect(reloaded.profiles[b.id]).toBeUndefined();
		expect(reloaded.profiles[a.id]).toBeDefined();
		expect(reloaded.lastUsedProfileId).toBe(a.id);
	});
});

describe('resetProfile', () => {
	it('preserves id + name but wipes progress and flags', () => {
		const blob = loadAll();
		const profile = createProfile(blob, 'Cassie');
		profile.currentLevel = 3;
		profile.currentRoomId = 'GG';
		profile.flags = { intro_seen: true, first_rock_seen: true };
		profile.hearts = { current: 5, pool: 7 };
		profile.perLevel['1'] = {
			collectedCheese: [{ roomId: 'SS', x: 3, y: 2 }],
			defeatedEnemies: [],
			consumedRocks: [],
			uncollectedHearts: [],
			visitedRooms: [],
		};
		saveProfile(blob, profile);

		resetProfile(blob, profile.id);
		const reloaded = loadAll();
		const after = reloaded.profiles[profile.id];
		expect(after?.id).toBe(profile.id);
		expect(after?.name).toBe('Cassie');
		expect(after?.currentLevel).toBe(1);
		expect(after?.currentRoomId).toBeNull();
		expect(after?.flags).toEqual({ intro_seen: false, first_rock_seen: false });
		expect(after?.hearts).toEqual({ current: 3, pool: 3 });
		expect(after?.perLevel).toEqual({});
	});
});

describe('migration from pre-Phase-11 keys', () => {
	it('folds intro_seen into a default profile and deletes the bare keys', () => {
		localStorage.setItem('intro_seen', 'true');
		localStorage.setItem('first_rock_seen', 'true');
		const blob = loadAll();
		expect(localStorage.getItem('intro_seen')).toBeNull();
		expect(localStorage.getItem('first_rock_seen')).toBeNull();

		const profile = blob.profiles[blob.lastUsedProfileId ?? ''];
		expect(profile?.name).toBe('Save 1');
		expect(profile?.flags).toEqual({ intro_seen: true, first_rock_seen: true });
	});

	it('writes the migrated state back to localStorage so the next load is a no-op', () => {
		localStorage.setItem('intro_seen', 'true');
		const first = loadAll();
		const original = first.profiles[first.lastUsedProfileId ?? ''];
		const second = loadAll();
		const after = second.profiles[second.lastUsedProfileId ?? ''];
		expect(after?.id).toBe(original?.id);
		expect(after?.flags.intro_seen).toBe(true);
	});

	it('migrates flags into an existing profile when one already exists', () => {
		const blob = loadAll();
		const existing = createProfile(blob, 'Alex');
		// Now simulate a stale legacy key co-existing with a profile.
		localStorage.setItem('intro_seen', 'true');

		const reloaded = loadAll();
		expect(reloaded.profiles[existing.id]?.flags.intro_seen).toBe(true);
		expect(localStorage.getItem('intro_seen')).toBeNull();
	});
});

describe('captureProfileFromState / applyProfileToState round-trip', () => {
	it('round-trips per-level cheese, hearts, and defeated enemies', () => {
		// tinyText has a cheese at (3, 2) and a jellyfish (patrol[0]) at (4, 4) in SS.
		const level = parseLevel(tinyText, 1);
		const state = createInitialState(level);
		state.lobster.tileX = 4;
		state.lobster.tileY = 5;
		state.lobster.hearts = 2;
		state.lobster.maxHearts = 5;
		state.lobster.carryingRock = true;
		state.collectedCheese.add('SS:3:2');
		state.heartDrops.add('SS:6:6');
		state.defeatedEnemies.add(defeatedEnemyKey('SS', 0));
		state.flags.intro_seen = true;

		const blob = loadAll();
		const profile = createProfile(blob, 'Cassie');
		captureProfileFromState(profile, state);
		saveProfile(blob, profile);

		// Simulate a fresh boot: build a new state from the same level, then
		// apply the saved profile.
		const reloaded = loadAll();
		const stored = reloaded.profiles[profile.id];
		expect(stored).toBeDefined();
		if (!stored) return;

		const fresh = createInitialState(level);
		applyProfileToState(fresh, stored);

		expect(fresh.lobster.maxHearts).toBe(5);
		expect(fresh.lobster.hearts).toBe(2);
		expect(fresh.lobster.carryingRock).toBe(true);
		expect(fresh.collectedCheese.has('SS:3:2')).toBe(true);
		expect(fresh.heartDrops.has('SS:6:6')).toBe(true);
		expect(fresh.defeatedEnemies.has(defeatedEnemyKey('SS', 0))).toBe(true);
		expect(fresh.flags.intro_seen).toBe(true);
	});

	it('drops cheese entries that no longer match the level geometry (resilience)', () => {
		const level = parseLevel(tinyText, 1);
		const state = createInitialState(level);
		// (9, 9) is a wall in tinyLevel and isn't a cheese tile — should be dropped on load.
		state.collectedCheese.add('SS:9:9');
		// (3, 2) IS a cheese in the level — should survive.
		state.collectedCheese.add('SS:3:2');

		const blob = loadAll();
		const profile = createProfile(blob, 'Cassie');
		captureProfileFromState(profile, state);

		const fresh = createInitialState(level);
		applyProfileToState(fresh, profile);
		expect(fresh.collectedCheese.has('SS:3:2')).toBe(true);
		expect(fresh.collectedCheese.has('SS:9:9')).toBe(false);
	});

	it('round-trips a consumed rock against a level that actually has rocks', () => {
		// Inline level: a 10×10 room with a single rock at (3, 3).
		const text = [
			'name: Rock Test',
			'theme: seaweed',
			'',
			'map:',
			'  [SS]',
			'',
			'[SS]',
			'##########',
			'#L.......#',
			'#........#',
			'#..R.....#',
			'#........#',
			'#........#',
			'#........#',
			'#........#',
			'#...F....#',
			'##########',
			'',
		].join('\n');
		const level = parseLevel(text, 1);
		const state = createInitialState(level);
		state.consumedRocks.add('SS:3:3');

		const blob = loadAll();
		const profile = createProfile(blob, 'Cassie');
		captureProfileFromState(profile, state);

		const fresh = createInitialState(level);
		applyProfileToState(fresh, profile);
		expect(fresh.consumedRocks.has('SS:3:3')).toBe(true);
	});

	it('places the lobster in the start room when currentRoomId no longer exists', () => {
		const level = parseLevel(tinyText, 1);
		const state = createInitialState(level);

		const blob = loadAll();
		const profile = createProfile(blob, 'Cassie');
		captureProfileFromState(profile, state);
		profile.currentRoomId = 'ZZ'; // not in the level
		profile.currentRoomEntry = { x: 99, y: 99 };

		const fresh = createInitialState(level);
		applyProfileToState(fresh, profile);
		expect(fresh.currentRoomId).toBe(level.startRoomId);
		// Should land somewhere placeable (door, spawn, or fallback).
		expect(fresh.lobster.tileX).toBeGreaterThanOrEqual(0);
		expect(fresh.lobster.tileY).toBeGreaterThanOrEqual(0);
	});

	it('clamps absurd hearts values back into a sane range', () => {
		const level = parseLevel(tinyText, 1);
		const blob = loadAll();
		const profile = createProfile(blob, 'Cassie');
		profile.hearts = { current: -99, pool: 999 };

		const fresh = createInitialState(level);
		applyProfileToState(fresh, profile);
		expect(fresh.lobster.maxHearts).toBeLessThanOrEqual(10);
		expect(fresh.lobster.maxHearts).toBeGreaterThanOrEqual(3);
		expect(fresh.lobster.hearts).toBeGreaterThan(0); // never spawn dead
	});
});

describe('effectiveHighestLevel + ratchet', () => {
	it('new profile starts unlocked at level 1', () => {
		const blob = loadAll();
		const profile = createProfile(blob);
		expect(profile.highestLevelReached).toBe(1);
		expect(effectiveHighestLevel(profile)).toBe(1);
	});

	it('falls back to currentLevel when the field is missing (legacy profile)', () => {
		const blob = loadAll();
		const profile = createProfile(blob);
		profile.currentLevel = 2;
		// @ts-expect-error — simulating an older save that predates the field.
		profile.highestLevelReached = undefined;
		expect(effectiveHighestLevel(profile)).toBe(2);
	});

	it('snaps "completed" profiles to 3 even without the field', () => {
		const blob = loadAll();
		const profile = createProfile(blob);
		profile.currentLevel = 'completed';
		profile.completed = true;
		// @ts-expect-error
		profile.highestLevelReached = undefined;
		expect(effectiveHighestLevel(profile)).toBe(3);
	});

	it('captureProfileFromState ratchets highestLevelReached upward', () => {
		const level = parseLevel(tinyText, 2); // levelN = 2
		const state = createInitialState(level);
		const blob = loadAll();
		const profile = createProfile(blob);
		expect(profile.highestLevelReached).toBe(1);
		captureProfileFromState(profile, state);
		expect(profile.highestLevelReached).toBe(2);
	});

	it('captureProfileFromState does NOT ratchet downward when revisiting an earlier level', () => {
		const level1 = parseLevel(tinyText, 1);
		const level2 = parseLevel(tinyText, 2);
		const blob = loadAll();
		const profile = createProfile(blob);

		// Reach level 2.
		captureProfileFromState(profile, createInitialState(level2));
		expect(profile.highestLevelReached).toBe(2);

		// Switch back to level 1 — highest stays at 2.
		captureProfileFromState(profile, createInitialState(level1));
		expect(profile.highestLevelReached).toBe(2);
	});

	it('captureProfileFromState snaps to 3 when the run completes', () => {
		const level = parseLevel(tinyText, 1);
		const state = createInitialState(level);
		state.gameComplete = true;
		const blob = loadAll();
		const profile = createProfile(blob);
		captureProfileFromState(profile, state);
		expect(profile.highestLevelReached).toBe(3);
	});
});
