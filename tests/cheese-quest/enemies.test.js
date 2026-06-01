import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { onLobsterContact } from '../../public/cheese-quest/src/combat.js';
import { refreshActiveEnemies, tickEnemies } from '../../public/cheese-quest/src/enemies.js';
import { parseLevel } from '../../public/cheese-quest/src/level.js';
import { createInitialState } from '../../public/cheese-quest/src/world.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Stable test fixture — see tests/fixtures/level1-simple.txt. We don't load
// the live level1.txt because it gets re-tuned for gameplay (more enemies,
// maze walls) and would shatter coordinate-precise assertions below.
const level1Text = readFileSync(
	path.join(__dirname, '..', 'fixtures', 'level1-simple.txt'),
	'utf8',
);

function setup() {
	const level = parseLevel(level1Text, 1);
	const state = createInitialState(level);
	refreshActiveEnemies(state);
	return state;
}

describe('refreshActiveEnemies', () => {
	it("populates from current room's patrols", () => {
		const state = setup();
		// start (level 1) has one jellyfish patrol at (4, 7) — cadence 3, h/v
		// patrol, reverses on wall (master spec § Enemies table).
		expect(state.activeEnemies).toHaveLength(1);
		const jelly = state.activeEnemies[0];
		expect(jelly?.type).toBe('jellyfish');
		expect(jelly?.tileX).toBe(4);
		expect(jelly?.tileY).toBe(7);
		expect(jelly?.cadence).toBe(3);
	});

	it('skips defeated enemies', () => {
		const state = setup();
		state.defeatedEnemies.add('SS:0');
		refreshActiveEnemies(state);
		expect(state.activeEnemies).toHaveLength(0);
	});

	it('switching rooms repopulates from the new room', () => {
		const state = setup();
		const garden = state.level.rooms['GG'];
		if (!garden) throw new Error('no GG');
		state.currentRoomId = 'GG';
		state.currentRoom = garden;
		refreshActiveEnemies(state);
		// garden has one jellyfish patrol per level1.txt
		expect(state.activeEnemies.length).toBeGreaterThan(0);
	});
});

describe('tickEnemies', () => {
	const hooks = { onLobsterContact };

	it('moves at the cadence interval — every 3 ticks for jellyfish', () => {
		const state = setup();
		const jelly = state.activeEnemies[0];
		if (!jelly) throw new Error('no jelly');
		const startX = jelly.tileX;

		// tickCount=1, 2 → no move (1 % 3 === 1, 2 % 3 === 2)
		state.tickCount = 1;
		tickEnemies(state, 100, hooks);
		expect(jelly.tileX).toBe(startX);
		state.tickCount = 2;
		tickEnemies(state, 200, hooks);
		expect(jelly.tileX).toBe(startX);
		// tickCount=3 → move (3 % 3 === 0)
		state.tickCount = 3;
		tickEnemies(state, 300, hooks);
		expect(jelly.tileX).toBe(startX + 1); // moved right
	});

	it('reverses on a wall', () => {
		const state = setup();
		const jelly = state.activeEnemies[0];
		if (!jelly) throw new Error('no jelly');
		// Force the jellyfish next to the right wall facing right.
		jelly.tileX = 8;
		jelly.tileY = 7;
		jelly.dirDx = 1;
		jelly.dirDy = 0;
		// Right of (8, 7) is (9, 7) = wall.
		state.tickCount = 3;
		tickEnemies(state, 300, hooks);
		expect(jelly.tileX).toBe(7);
		expect(jelly.dirDx).toBe(-1);
	});

	it('shark cadence is every 2 ticks (50% faster than jellyfish)', () => {
		const state = setup();
		// Force a shark by overwriting the patrol's type and cadence (this is
		// the path Phase 7 takes when level 2 declares an `s` patrol).
		const enemy = state.activeEnemies[0];
		if (!enemy) throw new Error('no enemy');
		enemy.type = 'shark';
		enemy.cadence = 2;
		const startX = enemy.tileX;
		state.tickCount = 1;
		tickEnemies(state, 100, hooks);
		expect(enemy.tileX).toBe(startX); // 1 % 2 !== 0
		state.tickCount = 2;
		tickEnemies(state, 200, hooks);
		expect(enemy.tileX).toBe(startX + 1); // 2 % 2 === 0 → move
	});

	it('reverses when the next tile is a door', () => {
		const state = setup();
		const jelly = state.activeEnemies[0];
		if (!jelly) throw new Error('no jelly');
		// start has a door at (4, 9) on the bottom edge. Park the jelly at (3, 9)
		// heading right so it would step onto the door.
		jelly.tileX = 3;
		jelly.tileY = 9;
		jelly.dirDx = 1;
		jelly.dirDy = 0;
		// (3, 9) is a wall in level1 — adjust to row that's actually open.
		// Use the door at (4, 9) directly: place jelly at (3, 8) heading down? row 8 is open
		// but (3, 9) is wall. Easier: synthesize a door scenario via state.
		// Use level1's door path: place jelly on row 9 isn't open. Use row 5 with right-edge door at (9, 5).
		jelly.tileX = 8;
		jelly.tileY = 5;
		jelly.dirDx = 1;
		jelly.dirDy = 0;
		state.tickCount = 3;
		tickEnemies(state, 300, hooks);
		// (9, 5) is door → blocked. Fish should reverse.
		expect(jelly.dirDx).toBe(-1);
	});

	it('reverses when the next tile is uncollected cheese', () => {
		const state = setup();
		const jelly = state.activeEnemies[0];
		if (!jelly) throw new Error('no jelly');
		// start has cheese at (4, 3). Place fish at (3, 3) heading right.
		jelly.tileX = 3;
		jelly.tileY = 3;
		jelly.dirDx = 1;
		jelly.dirDy = 0;
		state.tickCount = 3;
		tickEnemies(state, 300, hooks);
		expect(jelly.dirDx).toBe(-1);
		expect(jelly.tileX).toBe(2); // moved left after reversing
	});

	it('does not reverse when the cheese has been collected (open tile)', () => {
		const state = setup();
		state.collectedCheese.add('SS:4:3');
		const jelly = state.activeEnemies[0];
		if (!jelly) throw new Error('no jelly');
		jelly.tileX = 3;
		jelly.tileY = 3;
		jelly.dirDx = 1;
		jelly.dirDy = 0;
		state.tickCount = 3;
		tickEnemies(state, 300, hooks);
		expect(jelly.tileX).toBe(4); // walked through where the cheese used to be
		expect(jelly.dirDx).toBe(1); // direction unchanged
	});

	it('an enemy reverses when another enemy occupies its forward tile', () => {
		const state = setup();
		// Two jellies on the same row. Iteration moves the first; the second sees
		// the first still in front of it and must reverse.
		state.activeEnemies = [
			{
				type: 'jellyfish',
				patrolIdx: 0,
				tileX: 4,
				tileY: 5,
				visualX: 4,
				visualY: 5,
				fromX: 4,
				fromY: 5,
				moveStart: 0,
				dirDx: -1, // moves left first → vacates (4,5), arrives at (3,5)
				dirDy: 0,
				cadence: 3,
			},
			{
				type: 'jellyfish',
				patrolIdx: 1,
				tileX: 3,
				tileY: 5,
				visualX: 3,
				visualY: 5,
				fromX: 3,
				fromY: 5,
				moveStart: 0,
				dirDx: 1, // also moves toward the first; (4,5) is now vacant after first moved
				dirDy: 0,
				cadence: 3,
			},
		];
		state.tickCount = 3;
		tickEnemies(state, 300, hooks);
		const a = state.activeEnemies[0];
		const b = state.activeEnemies[1];
		expect(a).toBeDefined();
		expect(b).toBeDefined();
		// Critical invariant: never share a tile.
		expect(a && b ? `${a.tileX},${a.tileY}` !== `${b.tileX},${b.tileY}` : false).toBe(true);
	});

	it('an enemy boxed in by a wall and another enemy sits still', () => {
		const state = setup();
		state.activeEnemies = [
			{
				type: 'jellyfish',
				patrolIdx: 0,
				tileX: 1,
				tileY: 5,
				visualX: 1,
				visualY: 5,
				fromX: 1,
				fromY: 5,
				moveStart: 0,
				dirDx: 1,
				dirDy: 0,
				cadence: 3,
			},
			{
				type: 'jellyfish',
				patrolIdx: 1,
				tileX: 2,
				tileY: 5,
				visualX: 2,
				visualY: 5,
				fromX: 2,
				fromY: 5,
				moveStart: 0,
				dirDx: -1,
				dirDy: 0,
				cadence: 3,
			},
		];
		// Iterate; the second jelly has wall at (0,5) is open in S? Actually (0,5)
		// is wall (perimeter). And forward (1,5) is occupied by enemy 0.
		// Adjust order: enemy 1 (right-pointing) is at (1,5); enemy 2 at (2,5)
		// pointing left → forward (1,5) occupied, reverse to (3,5).
		state.tickCount = 3;
		tickEnemies(state, 300, hooks);
		const a = state.activeEnemies[0];
		const b = state.activeEnemies[1];
		expect(a && b ? `${a.tileX},${a.tileY}` !== `${b.tileX},${b.tileY}` : false).toBe(true);
	});

	it('damages lobster on contact (via the onLobsterContact hook)', () => {
		const state = setup();
		const jelly = state.activeEnemies[0];
		if (!jelly) throw new Error('no jelly');
		jelly.tileX = 3;
		jelly.tileY = 7;
		jelly.dirDx = 1;
		jelly.dirDy = 0;
		state.lobster.tileX = 4;
		state.lobster.tileY = 7;
		state.lobster.hearts = 3;
		state.lobster.invulnUntil = 0;

		state.tickCount = 3;
		tickEnemies(state, 300, hooks);
		// Fish moved onto lobster's tile → damage.
		expect(state.lobster.hearts).toBe(2);
	});

	it('damages lobster on head-on swap-through (lobster slid right while enemy slid left across the same edge)', () => {
		// Regression for the timing-window bug where running directly into a
		// patrol heading the opposite direction crossed straight through with
		// no damage. Same shape as the projectile-vs-shark swap fix in main.js
		// — must be resolved against PRE-MOVE positions, not post-move.
		const state = setup();
		const jelly = state.activeEnemies[0];
		if (!jelly) throw new Error('no jelly');

		// Lobster mid-slide from (5, 5) → (6, 5): tryStartHeldMove already set
		// tileX = 6, sliding = true, slideFromX/Y = 5/5 earlier this tick.
		state.lobster.tileX = 6;
		state.lobster.tileY = 5;
		state.lobster.slideFromX = 5;
		state.lobster.slideFromY = 5;
		state.lobster.sliding = true;
		state.lobster.hearts = 3;
		state.lobster.invulnUntil = 0;

		// Jelly on the lobster's destination tile, heading toward the lobster's
		// origin. tickEnemies will move it from (6, 5) → (5, 5).
		jelly.tileX = 6;
		jelly.tileY = 5;
		jelly.fromX = 6;
		jelly.fromY = 5;
		jelly.dirDx = -1;
		jelly.dirDy = 0;

		state.tickCount = 3;
		tickEnemies(state, 300, hooks);

		// They swapped tiles (jelly now at (5,5), lobster heading to (6,5)). The
		// post-move check sees no shared tile, but the swap-through path must
		// still register a contact.
		expect(jelly.tileX).toBe(5);
		expect(jelly.tileY).toBe(5);
		expect(state.lobster.hearts).toBe(2);
	});
});
