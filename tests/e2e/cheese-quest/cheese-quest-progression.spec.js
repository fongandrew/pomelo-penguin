import { expect, test } from '@playwright/test';

/**
 * Phase 5 — cheese pickup, finish flag, level progression.
 */

test.describe('Phase 5 progression', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
	});

	test('HUD shows an initial 0 / N cheese counter', async ({ page }) => {
		const cheeseHud = await page.locator('#hud-cheese').textContent();
		expect(cheeseHud).toMatch(/^🧀 0 \/ \d+$/);
	});

	test('walking onto a cheese tile picks it up; HUD increments', async ({ page }) => {
		// SS spawn room has cheese at (3, 3) per level1.txt.
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(2, 3, 'right'),
		);
		await page.keyboard.press('ArrowRight'); // tap-step onto (3, 3)
		await page.waitForFunction(() => {
			const g = /** @type {any} */ (window).__game;
			return g.state.collectedCheese.size === 1;
		});
		const hudText = await page.locator('#hud-cheese').textContent();
		expect(hudText).toMatch(/^🧀 1 \/ \d+$/);
	});

	test('cheeseRemainingInLevel transitions from positive to zero after collectAllCheese', async ({
		page,
	}) => {
		const before = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return g.state.collectedCheese.size;
		});
		expect(before).toBe(0);

		await page.evaluate(() => /** @type {any} */ (window).__game.debug.collectAllCheese());

		const remaining = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			let total = 0;
			for (const r of Object.values(g.state.level.rooms))
				total += /** @type {any} */ (r).cheeseTiles.length;
			return total - g.state.collectedCheese.size;
		});
		expect(remaining).toBe(0);
	});

	test('flag with incomplete cheese does NOT advance the level', async ({ page }) => {
		// attic.finish is at (5, 7); attic is a different room. Just place the
		// lobster there manually for this test.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'AA';
			g.state.currentRoom = g.state.level.rooms.AA;
			g.debug.placeLobster(4, 7, 'right');
		});
		await page.keyboard.press('ArrowRight'); // step onto (5, 7) = finish
		await page.waitForTimeout(400); // allow slide to complete + would-be transition
		const after = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return { levelN: g.state.level.levelN, complete: g.state.levelComplete };
		});
		expect(after.levelN).toBe(1); // unchanged
		expect(after.complete).toBe(false);
	});

	test('flag with all cheese collected advances to level 2', async ({ page }) => {
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.debug.collectAllCheese();
			g.state.currentRoomId = 'AA';
			g.state.currentRoom = g.state.level.rooms.AA;
			// AA's finish flag is at (8, 9) — approach from above.
			g.debug.placeLobster(8, 8, 'down');
		});
		await page.keyboard.press('ArrowDown');
		// Wait for the level-complete overlay to show.
		await expect(page.getByTestId('level-complete')).toBeVisible();
		// Then for the next level to load.
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.level.levelN === 2,
			null,
			{ timeout: 5000 },
		);
		await expect(page.getByTestId('level-complete')).toBeHidden();
	});

	test('beating level 3 shows the game-complete overlay', async ({ page }) => {
		await page.evaluate(async () => {
			const g = /** @type {any} */ (window).__game;
			await g.debug.loadLevel(3);
			g.debug.collectAllCheese();
			// Level 3's finish flag is in room 77 at (8, 9). Jump there directly.
			g.state.currentRoomId = '77';
			g.state.currentRoom = g.state.level.rooms['77'];
			g.debug.refreshEnemies();
			g.debug.placeLobster(8, 8, 'down');
		});
		await page.keyboard.press('ArrowDown'); // step onto F at (8, 9)
		await expect(page.getByTestId('game-complete')).toBeVisible({ timeout: 5000 });
		const after = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.gameComplete,
		);
		expect(after).toBe(true);
	});

	test('loadLevel resets per-level state but keeps the max-hearts pool', async ({ page }) => {
		// Bump the pool, collect some cheese, then re-load level 1.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.lobster.maxHearts = 5;
			g.state.lobster.hearts = 5;
			g.debug.collectAllCheese();
		});
		await page.evaluate(() => /** @type {any} */ (window).__game.debug.loadLevel(1));
		const after = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return {
				maxHearts: g.state.lobster.maxHearts,
				hearts: g.state.lobster.hearts,
				cheeseSize: g.state.collectedCheese.size,
				carrying: g.state.lobster.carryingRock,
			};
		});
		expect(after.maxHearts).toBe(5); // pool persists
		expect(after.hearts).toBe(5); // refilled
		expect(after.cheeseSize).toBe(0); // reset
		expect(after.carrying).toBe(false); // dropped on level transition
	});
});
