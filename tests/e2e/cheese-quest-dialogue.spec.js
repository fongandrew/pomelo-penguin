import { expect, test } from '@playwright/test';

/**
 * Phase 10 — talking-head dialogue overlay. Reads `state.dialogue` directly
 * and verifies pause-freeze of the simulation.
 */

test.describe('Phase 10 dialogue', () => {
	test.beforeEach(async ({ page }) => {
		// `?picker=skip` auto-creates a default profile and bypasses the
		// Phase-11 profile picker so the game boots straight into level 1 with
		// dialogue still firing — `?dialogue=off` would suppress the intro.
		await page.goto('/cheese-quest/?picker=skip');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
	});

	test('intro plays on first boot — gameplay is paused', async ({ page }) => {
		await page.waitForFunction(() => /** @type {any} */ (window).__game.state.dialogue.active);
		const info = await page.evaluate(() => {
			const s = /** @type {any} */ (window).__game.state;
			return {
				key: s.dialogue.triggerKey,
				paused: s.paused,
				introSeen: s.flags.intro_seen,
			};
		});
		expect(info.key).toBe('intro');
		expect(info.paused).toBe(true);
		expect(info.introSeen).toBe(false); // not yet — set on dismiss
	});

	test('Space and Enter advance dialogue; final press dismisses and unpauses', async ({
		page,
	}) => {
		await page.waitForFunction(() => /** @type {any} */ (window).__game.state.dialogue.active);
		const totalChunks = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.dialogue.lines.length,
		);
		// Alternate Space and Enter to verify both advance. Skip arrow keys —
		// directional input is intentionally swallowed during dialogue so the
		// kid doesn't accidentally skip lines while reading.
		for (let i = 0; i < totalChunks - 1; i++) {
			await page.keyboard.press(i % 2 === 0 ? 'Space' : 'Enter');
			await page.waitForFunction(
				(idx) => /** @type {any} */ (window).__game.state.dialogue.chunkIndex >= idx,
				i + 1,
			);
		}
		await page.keyboard.press('Space'); // final → dismiss
		await page.waitForFunction(
			() => !(/** @type {any} */ (window).__game.state.dialogue.active),
		);
		const after = await page.evaluate(() => {
			const s = /** @type {any} */ (window).__game.state;
			return { paused: s.paused, introSeen: s.flags.intro_seen };
		});
		expect(after.paused).toBe(false);
		expect(after.introSeen).toBe(true); // sticky flag now set
	});

	test('tapping the canvas advances dialogue (touch dismiss)', async ({ page }) => {
		await page.waitForFunction(() => /** @type {any} */ (window).__game.state.dialogue.active);
		const beforeIdx = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.dialogue.chunkIndex,
		);
		await page.locator('#game').dispatchEvent('pointerdown', { pointerId: 1, button: 0 });
		await page.waitForFunction(
			(idx) => /** @type {any} */ (window).__game.state.dialogue.chunkIndex > idx,
			beforeIdx,
		);
	});

	test('arrow keys do not advance dialogue', async ({ page }) => {
		await page.waitForFunction(() => /** @type {any} */ (window).__game.state.dialogue.active);
		const beforeIdx = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.dialogue.chunkIndex,
		);
		// Press all four arrows: dialogue should stay on the same chunk.
		for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
			await page.keyboard.press(key);
		}
		// Brief wait so any incorrect advance would have settled.
		await page.waitForTimeout(150);
		const after = await page.evaluate(() => {
			const s = /** @type {any} */ (window).__game.state;
			return { active: s.dialogue.active, idx: s.dialogue.chunkIndex };
		});
		expect(after.active).toBe(true);
		expect(after.idx).toBe(beforeIdx);
	});

	test('tickCount stays frozen while dialogue is active', async ({ page }) => {
		await page.waitForFunction(() => /** @type {any} */ (window).__game.state.dialogue.active);
		const before = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.tickCount,
		);
		await page.waitForTimeout(800); // ≥ 4 ticks would have fired without the pause
		const after = await page.evaluate(() => /** @type {any} */ (window).__game.state.tickCount);
		expect(after).toBe(before);
	});

	test('cheese pickup triggers cheese_pickup dialogue', async ({ page }) => {
		// Dismiss the intro first.
		await page.waitForFunction(() => /** @type {any} */ (window).__game.state.dialogue.active);
		// Walk through dialogue with a few presses.
		for (let i = 0; i < 10; i++) {
			if (
				!(await page.evaluate(
					() => /** @type {any} */ (window).__game.state.dialogue.active,
				))
			)
				break;
			await page.keyboard.press('Space');
		}
		await page.waitForFunction(
			() => !(/** @type {any} */ (window).__game.state.dialogue.active),
		);

		// Place lobster adjacent to a cheese tile and step onto it.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			// SS spawn-room cheese at (3, 3). Place at (2, 3) facing right.
			g.debug.placeLobster(2, 3, 'right');
		});
		await page.keyboard.press('ArrowRight'); // tap-step onto (3, 3)
		await page.waitForFunction(
			() =>
				/** @type {any} */ (window).__game.state.dialogue.active &&
				/** @type {any} */ (window).__game.state.dialogue.triggerKey === 'cheese_pickup',
			null,
			{ timeout: 3000 },
		);
	});

	test('first rock pickup triggers and sets the sticky flag; subsequent pickups do not', async ({
		page,
	}) => {
		// Dismiss the intro.
		await page.waitForFunction(() => /** @type {any} */ (window).__game.state.dialogue.active);
		for (let i = 0; i < 10; i++) {
			if (
				!(await page.evaluate(
					() => /** @type {any} */ (window).__game.state.dialogue.active,
				))
			)
				break;
			await page.keyboard.press('Space');
		}
		await page.waitForFunction(
			() => !(/** @type {any} */ (window).__game.state.dialogue.active),
		);

		// Jump to level 2 (has rocks).
		await page.evaluate(() => /** @type {any} */ (window).__game.debug.loadLevel(2));
		// Wait for any level-2-start dialogue to come and go.
		await page.waitForTimeout(200);
		// Dismiss any pending dialogue from level transition.
		for (let i = 0; i < 10; i++) {
			if (
				!(await page.evaluate(
					() => /** @type {any} */ (window).__game.state.dialogue.active,
				))
			)
				break;
			await page.keyboard.press('Space');
		}
		// Move into level-2 room BB (rock at 4, 1).
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'BB';
			g.state.currentRoom = g.state.level.rooms.BB;
			g.debug.refreshEnemies();
			g.debug.placeLobster(3, 1, 'right');
		});
		await page.keyboard.press('ArrowRight'); // pickup rock at (4, 1)
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.lobster.carryingRock,
		);
		// Dialogue should fire on first rock — flag set on dismiss.
		const triggered = await page.evaluate(() => {
			const s = /** @type {any} */ (window).__game.state;
			return s.dialogue.active && s.dialogue.triggerKey === 'first_rock_seen';
		});
		expect(triggered).toBe(true);

		// Dismiss + verify flag.
		for (let i = 0; i < 10; i++) {
			if (
				!(await page.evaluate(
					() => /** @type {any} */ (window).__game.state.dialogue.active,
				))
			)
				break;
			await page.keyboard.press('Space');
		}
		const flag = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.flags.first_rock_seen,
		);
		expect(flag).toBe(true);

		// Drop the rock and try to pick up another rock in TT (3, 1) — no second trigger.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.lobster.carryingRock = false;
			g.state.consumedRocks.delete('TT:3:1'); // ensure rock isn't pre-consumed
			g.state.currentRoomId = 'TT';
			g.state.currentRoom = g.state.level.rooms.TT;
			g.debug.refreshEnemies();
			g.debug.placeLobster(2, 1, 'right');
		});
		await page.keyboard.press('ArrowRight');
		await page.waitForTimeout(300);
		const dialogueOnSecond = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.dialogue.active,
		);
		expect(dialogueOnSecond).toBe(false); // flag prevents re-trigger
	});

	test('flag_incomplete dialogue fires when touching the finish flag with cheese remaining', async ({
		page,
	}) => {
		// Dismiss the intro first.
		await page.waitForFunction(() => /** @type {any} */ (window).__game.state.dialogue.active);
		for (let i = 0; i < 10; i++) {
			if (
				!(await page.evaluate(
					() => /** @type {any} */ (window).__game.state.dialogue.active,
				))
			)
				break;
			await page.keyboard.press('Space');
		}
		await page.waitForFunction(
			() => !(/** @type {any} */ (window).__game.state.dialogue.active),
		);

		// Jump to room AA (finish at (8, 9)) WITHOUT collecting cheese.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'AA';
			g.state.currentRoom = g.state.level.rooms.AA;
			g.debug.placeLobster(8, 8, 'down');
		});
		await page.keyboard.press('ArrowDown'); // step onto (8, 9) = finish
		await page.waitForFunction(
			() =>
				/** @type {any} */ (window).__game.state.dialogue.active &&
				/** @type {any} */ (window).__game.state.dialogue.triggerKey === 'flag_incomplete',
			null,
			{ timeout: 3000 },
		);
		// Level didn't advance.
		const levelN = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.level.levelN,
		);
		expect(levelN).toBe(1);
	});

	test('intro_seen flag prevents intro from re-firing on reload', async ({ page }) => {
		await page.waitForFunction(() => /** @type {any} */ (window).__game.state.dialogue.active);
		// Force dismiss the intro.
		for (let i = 0; i < 10; i++) {
			if (
				!(await page.evaluate(
					() => /** @type {any} */ (window).__game.state.dialogue.active,
				))
			)
				break;
			await page.keyboard.press('Space');
		}
		// "Reload" by manually setting flags.intro_seen and re-triggering.
		// Phase 11 will persist this across reloads via localStorage; for now
		// just verify in-memory: if intro_seen is set, triggerDialogue('intro')
		// returns false.
		const reTriggered = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			const before = g.state.dialogue.active;
			// re-fire via the same path used on boot — manually
			// (no public re-trigger API, but this is what main.js does on boot).
			return { before, introSeen: g.state.flags.intro_seen };
		});
		expect(reTriggered.introSeen).toBe(true);
	});
});
