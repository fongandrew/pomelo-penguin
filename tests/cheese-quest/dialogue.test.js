import { describe, expect, it } from 'vitest';

import {
	advanceDialogue,
	dismissDialogue,
	parseDialogue,
	triggerDialogue,
} from '../../public/cheese-quest/src/dialogue.js';
import { createInitialState } from '../../public/cheese-quest/src/world.js';

describe('parseDialogue', () => {
	it('parses keyed entries with a speaker and one chunk per line', () => {
		const text = `
[intro]
> bousey
First chunk.
Second chunk.

[level2_start]
> bousey
Welcome.
`;
		const map = parseDialogue(text);
		expect(map.has('intro')).toBe(true);
		expect(map.get('intro')?.name).toBe('bousey');
		expect(map.get('intro')?.variants).toEqual([['First chunk.', 'Second chunk.']]);
		expect(map.get('level2_start')?.variants).toEqual([['Welcome.']]);
	});

	it('parses multiple variants separated by ~~~', () => {
		const text = `
[cheese_pickup]
> bousey
That's one!
~~~
Yum.
Cheese forever.
~~~
Nice grab.
`;
		const entry = parseDialogue(text).get('cheese_pickup');
		expect(entry?.variants).toEqual([
			["That's one!"],
			['Yum.', 'Cheese forever.'],
			['Nice grab.'],
		]);
	});

	it('attaches a portrait emoji based on the speaker name', () => {
		const text = `[a]\n> bousey\nHi.`;
		expect(parseDialogue(text).get('a')?.portrait).toBe('🐭');
	});

	it('skips comment lines starting with #', () => {
		const text = `# top-level comment\n[a]\n> bousey\n# inner comment\nHello.`;
		const map = parseDialogue(text);
		expect(map.get('a')?.variants).toEqual([['Hello.']]);
	});
});

describe('triggerDialogue / advance / dismiss', () => {
	function setupState() {
		const state = createInitialState();
		state.dialogueDb = parseDialogue(`
[intro]
> bousey
First.
Second.

[cheese_pickup]
> bousey
Yum.
`);
		return state;
	}

	it('opens overlay, copies the entry, pauses, records pausedAt', () => {
		const state = setupState();
		const opened = triggerDialogue(state, 'intro', 1000);
		expect(opened).toBe(true);
		expect(state.dialogue.active).toBe(true);
		expect(state.dialogue.lines).toEqual(['First.', 'Second.']);
		expect(state.dialogue.chunkIndex).toBe(0);
		expect(state.paused).toBe(true);
		expect(state.pausedAt).toBe(1000);
	});

	it('rotates through variants round-robin on repeated triggers', () => {
		const state = setupState();
		state.dialogueDb = parseDialogue(`
[ping]
> bousey
A
~~~
B
~~~
C
`);
		const seen = [];
		for (let i = 0; i < 5; i++) {
			triggerDialogue(state, 'ping', 1000 + i);
			seen.push(state.dialogue.lines[0]);
			// Advance + dismiss to get back to a clean state for the next trigger.
			advanceDialogue(state, 1000 + i);
		}
		// 5 triggers, 3 variants → A, B, C, A, B
		expect(seen).toEqual(['A', 'B', 'C', 'A', 'B']);
	});

	it('does not re-open if a dialogue is already active', () => {
		const state = setupState();
		triggerDialogue(state, 'intro', 1000);
		const reopened = triggerDialogue(state, 'cheese_pickup', 1500);
		expect(reopened).toBe(false);
		// Original entry preserved.
		expect(state.dialogue.lines[0]).toBe('First.');
	});

	it('does not open if the trigger has no entry', () => {
		const state = setupState();
		const opened = triggerDialogue(state, 'no_such_key', 1000);
		expect(opened).toBe(false);
		expect(state.dialogue.active).toBe(false);
	});

	it('does not re-open after the per-trigger flag is set', () => {
		const state = setupState();
		state.flags.intro_seen = true;
		const opened = triggerDialogue(state, 'intro', 1000);
		expect(opened).toBe(false);
	});

	it('advance steps through chunks; the last advance dismisses', () => {
		const state = setupState();
		triggerDialogue(state, 'intro', 1000);
		expect(state.dialogue.chunkIndex).toBe(0);
		advanceDialogue(state, 1100);
		expect(state.dialogue.active).toBe(true);
		expect(state.dialogue.chunkIndex).toBe(1);
		advanceDialogue(state, 1200);
		expect(state.dialogue.active).toBe(false); // dismissed past the end
	});

	it('dismiss sets the per-trigger flag (intro → intro_seen)', () => {
		const state = setupState();
		triggerDialogue(state, 'intro', 1000);
		dismissDialogue(state, 1500);
		expect(state.flags.intro_seen).toBe(true);
	});

	it('dismiss shifts elapsed-time timestamps forward by the pause duration', () => {
		const state = setupState();
		state.lobster.invulnUntil = 1500;
		state.lobster.attackCooldownUntil = 1300;
		state.lobster.attackBurstUntil = 1200;
		state.activeEnemies = [
			{
				type: 'jellyfish',
				patrolIdx: 0,
				tileX: 5,
				tileY: 5,
				visualX: 5,
				visualY: 5,
				fromX: 4,
				fromY: 5,
				moveStart: 800,
				dirDx: 1,
				dirDy: 0,
				cadence: 3,
			},
		];
		state.projectiles.push({
			spawnedAt: 900,
			spawnX: 1,
			spawnY: 5,
			facing: 'right',
			tilesChecked: -1,
		});
		state.inkTiles.set('SS:5:5', 4000);

		triggerDialogue(state, 'intro', 1000);
		dismissDialogue(state, 6000); // 5s pause

		expect(state.lobster.invulnUntil).toBe(1500 + 5000);
		expect(state.lobster.attackCooldownUntil).toBe(1300 + 5000);
		expect(state.lobster.attackBurstUntil).toBe(1200 + 5000);
		expect(state.activeEnemies[0]?.moveStart).toBe(800 + 5000);
		expect(state.projectiles[0]?.spawnedAt).toBe(900 + 5000);
		expect(state.inkTiles.get('SS:5:5')).toBe(4000 + 5000);
		expect(state.paused).toBe(false);
		expect(state.pausedAt).toBeNull();
	});
});
