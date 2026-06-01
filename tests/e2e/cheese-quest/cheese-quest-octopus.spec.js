import { expect, test } from '@playwright/test';

/**
 * Phase 8 — octopus + ink + level 3 + completion.
 *
 * Reads ink state directly from `__game.state.inkTiles` rather than pixel-
 * diffing the canvas (master spec convention).
 */

test.describe('Phase 8 octopus & ink', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		// Jump to level 3 for these tests.
		await page.evaluate(() => /** @type {any} */ (window).__game.debug.loadLevel(3));
	});

	test('approach within Chebyshev 2 emits a 3×3 ink cluster around the octopus', async ({
		page,
	}) => {
		// Level 3 room ZZ has an octopus at (4, 3). Force-jump there and place
		// the lobster within range.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'ZZ';
			g.state.currentRoom = g.state.level.rooms.ZZ;
			g.debug.refreshEnemies();
			g.debug.placeLobster(4, 5, 'down');
		});
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.inkTiles.size > 0,
		);
		const inkSize = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.inkTiles.size,
		);
		// 3×3 around (4, 3) = 9 tiles, all in-bounds.
		expect(inkSize).toBe(9);
	});

	test('out of range = no ink', async ({ page }) => {
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'BB';
			g.state.currentRoom = g.state.level.rooms.BB;
			g.debug.refreshEnemies();
			// Lobster far away from the octopus at (4, 8).
			g.debug.placeLobster(1, 1, 'right');
		});
		// Wait long enough that any pre-existing ink has expired.
		await page.waitForTimeout(400);
		const inkSize = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.inkTiles.size,
		);
		expect(inkSize).toBe(0);
	});

	test('ink expires after duration when lobster moves away', async ({ page }) => {
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'ZZ';
			g.state.currentRoom = g.state.level.rooms.ZZ;
			g.debug.refreshEnemies();
			g.debug.placeLobster(4, 5, 'down');
		});
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.inkTiles.size > 0,
		);
		// Move out of range; manually shorten the existing entries' expiry so
		// the test doesn't have to wait the full 3s.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.debug.placeLobster(1, 1, 'right');
			const soon = performance.now() + 100;
			for (const k of g.state.inkTiles.keys()) g.state.inkTiles.set(k, soon);
		});
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.inkTiles.size === 0,
			null,
			{ timeout: 3000 },
		);
	});

	test('octopus damages the lobster on shared tile while inked', async ({ page }) => {
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'ZZ';
			g.state.currentRoom = g.state.level.rooms.ZZ;
			g.debug.refreshEnemies();
			g.debug.setHearts(3);
			// Park the lobster directly on the octopus tile (4, 3).
			g.debug.placeLobster(4, 3, 'down');
		});
		// Wait for ink to emit AND for the contact damage check to apply.
		await page.waitForFunction(() => {
			const g = /** @type {any} */ (window).__game;
			return g.state.inkTiles.size > 0 && g.state.lobster.hearts < 3;
		});
		const after = await page.evaluate(() => ({
			hearts: /** @type {any} */ (window).__game.state.lobster.hearts,
			inkSize: /** @type {any} */ (window).__game.state.inkTiles.size,
			invuln: /** @type {any} */ (window).__game.state.lobster.invulnUntil,
		}));
		expect(after.hearts).toBe(2);
		expect(after.inkSize).toBeGreaterThan(0);
		expect(after.invuln).toBeGreaterThan(0);
	});

	test('thrown rock kills the inked octopus by tile coords', async ({ page }) => {
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'ZZ';
			g.state.currentRoom = g.state.level.rooms.ZZ;
			g.debug.refreshEnemies();
			g.state.lobster.carryingRock = true;
			// Stand at (4, 5) facing up — within ink range, with the octopus
			// at (4, 3) two tiles above. Throw will hit it.
			g.debug.placeLobster(4, 5, 'up');
		});
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.inkTiles.size > 0,
		);
		const enemiesBefore = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.activeEnemies.length,
		);
		await page.keyboard.press('Space');
		await page.waitForFunction(
			(b) => /** @type {any} */ (window).__game.state.activeEnemies.length === b - 1,
			enemiesBefore,
			{ timeout: 3000 },
		);
		const remaining = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.activeEnemies.length,
		);
		expect(remaining).toBe(enemiesBefore - 1);
	});
});

test.describe('Phase 8 completion screen', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
	});

	test('beating level 3 shows the game-complete overlay', async ({ page }) => {
		await page.evaluate(async () => {
			const g = /** @type {any} */ (window).__game;
			await g.debug.loadLevel(3);
			g.debug.collectAllCheese();
			// Move to room 77's finish flag at (8, 9).
			g.state.currentRoomId = '77';
			g.state.currentRoom = g.state.level.rooms['77'];
			g.debug.refreshEnemies();
			g.debug.placeLobster(8, 8, 'down');
		});
		await page.keyboard.press('ArrowDown'); // step onto (8, 9) = F
		await expect(page.getByTestId('game-complete')).toBeVisible({ timeout: 5000 });
		const complete = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.gameComplete,
		);
		expect(complete).toBe(true);
	});
});
