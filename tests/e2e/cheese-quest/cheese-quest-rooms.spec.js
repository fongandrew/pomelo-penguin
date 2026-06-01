import { expect, test } from '@playwright/test';

/**
 * Phase 4 — multi-room world & door transitions.
 */

test.describe('Phase 4 rooms & doors', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
	});

	test('boots into level 1 spawn room', async ({ page }) => {
		const info = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return { level: g.state.level.name, roomId: g.state.currentRoomId };
		});
		expect(info.level).toBe('Level 1 — The Seaweed Shallows');
		expect(info.roomId).toBe('SS');
	});

	test('walking onto a door swaps to the target room', async ({ page }) => {
		// SS's right-edge door is at (9, 3). Place lobster at (8, 3) facing right.
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(8, 3, 'right'),
		);
		await page.keyboard.down('ArrowRight');
		// Wait until we've transitioned (currentRoomId changes).
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.currentRoomId === 'GG',
			null,
			{ timeout: 3000 },
		);
		await page.keyboard.up('ArrowRight');

		const after = await page.evaluate(() => ({
			roomId: /** @type {any} */ (window).__game.state.currentRoomId,
			lobster: /** @type {any} */ (window).__game.state.lobster,
		}));
		expect(after.roomId).toBe('GG');
		// GG's left-edge entry door is at (0, 3) — auto-paired with SS's right-edge at y=3.
		expect(after.lobster.tileX).toBe(0);
		expect(after.lobster.tileY).toBe(3);
		expect(after.lobster.justTransitioned).toBe(true);
	});

	test('justTransitioned suppresses the immediate auto-bounce', async ({ page }) => {
		// Plant the lobster on GG's entry door (0, 5) with the flag set, then
		// idle for a few ticks. Without the flag, the slide-complete logic would
		// re-trigger the door immediately on next entry. With the flag, we stay in GG.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'GG';
			g.state.currentRoom = g.state.level.rooms.GG;
			g.debug.placeLobster(0, 5, 'right');
			g.state.lobster.justTransitioned = true;
		});
		await page.waitForTimeout(500);
		const after = await page.evaluate(() => ({
			roomId: /** @type {any} */ (window).__game.state.currentRoomId,
			lobster: /** @type {any} */ (window).__game.state.lobster,
		}));
		expect(after.roomId).toBe('GG');
		expect(after.lobster.tileX).toBe(0);
		expect(after.lobster.tileY).toBe(5);
	});

	test('pressing the through-direction while on a door exits immediately, regardless of facing', async ({
		page,
	}) => {
		// Land on GG's entry door (0, 3) — through-direction is 'left' (back to SS).
		// Lobster faces 'right' from arriving via SS's right-edge door, so
		// pressing 'left' is "different from facing" — would be a turn-only in
		// normal logic. With the fix, it should immediately transition back.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'GG';
			g.state.currentRoom = g.state.level.rooms.GG;
			g.debug.placeLobster(0, 3, 'right');
			g.state.lobster.justTransitioned = true;
		});
		await page.keyboard.press('ArrowLeft');
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.currentRoomId === 'SS',
			null,
			{ timeout: 3000 },
		);
		const after = await page.evaluate(() => ({
			roomId: /** @type {any} */ (window).__game.state.currentRoomId,
			lobster: /** @type {any} */ (window).__game.state.lobster,
		}));
		expect(after.roomId).toBe('SS');
		// Landed on SS's right-edge door at (9, 3).
		expect(after.lobster.tileX).toBe(9);
		expect(after.lobster.tileY).toBe(3);
	});

	test('stepping off the entry door clears justTransitioned', async ({ page }) => {
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'GG';
			g.state.currentRoom = g.state.level.rooms.GG;
			g.debug.placeLobster(0, 5, 'right');
			g.state.lobster.justTransitioned = true;
		});
		// Step right one tile (off the door).
		await page.keyboard.press('ArrowRight');
		await page.waitForFunction(() => {
			const l = /** @type {any} */ (window).__game.state.lobster;
			return l.tileX === 1 && !l.sliding;
		});
		const after = await page.evaluate(() => /** @type {any} */ (window).__game.state.lobster);
		expect(after.justTransitioned).toBe(false);
		expect(after.tileX).toBe(1);
	});

	test('level fetch URL resolves to /cheese-quest/levels/... (relative-path regression check)', async ({
		page,
	}) => {
		/** @type {string[]} */
		const levelRequestUrls = [];
		page.on('request', (req) => {
			if (req.url().includes('/levels/')) levelRequestUrls.push(req.url());
		});
		// After the per-app refactor, in-app paths are relative (`./levels/...`)
		// rather than absolute. The relative form depends on the document base
		// being `/cheese-quest/` (with trailing slash); no-trailing-slash visits
		// 301 to the slashed form via `_redirects` (Netlify) / `serve.json` (dev).
		// `cheese-quest-boot.spec.js` exercises that redirect; this test verifies
		// the resolved fetch URL is what we expect once the page is loaded.
		await page.goto('/cheese-quest/?picker=skip');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		expect(levelRequestUrls.some((u) => u.endsWith('/cheese-quest/levels/level1.txt'))).toBe(
			true,
		);
	});

	test('bad level file → error panel and __game.error exposed', async ({ page }) => {
		await page.route('**/levels/level1.txt', (route) => {
			route.fulfill({
				status: 200,
				contentType: 'text/plain',
				body: 'name: bad\ntheme: seaweed\nrooms:\n  oops:\n    spawn: yes\n    doors: {}\n',
			});
		});
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const err = await page.evaluate(() => /** @type {any} */ (window).__game.error);
		expect(err).toBeTruthy();
		expect(err.message).toMatch(/No \[room\] blocks/);
	});
});
