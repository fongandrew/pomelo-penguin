import { expect, test } from '@playwright/test';

/**
 * Phase 3 — keyboard movement, tap-vs-hold, slide chaining, wall block,
 * blur-releases. Uses `window.__game.debug.placeLobster` to position the
 * lobster without depending on the room layout.
 */

test.describe('Phase 3 movement & input', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		await page.locator('#game').focus();
	});

	// Note: rows 4-5, cols 4-5 are an inner wall block in the hardcoded room.
	// Tests use tile (1, 3) and similar known-open positions.

	test('tap to turn: pressing a new direction rotates without stepping', async ({ page }) => {
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(2, 2, 'right'),
		);
		await page.keyboard.press('ArrowDown'); // press+release — quick tap
		const lobster = await page.evaluate(() => /** @type {any} */ (window).__game.state.lobster);
		expect(lobster.tileX).toBe(2);
		expect(lobster.tileY).toBe(2);
		expect(lobster.facing).toBe('down');
	});

	test('tap to step: pressing the facing direction takes one step', async ({ page }) => {
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(1, 3, 'right'),
		);
		await page.keyboard.press('ArrowRight'); // tap matches facing → tap-step
		// Drained on next render frame — wait a beat for it to commit and slide.
		await page.waitForFunction(
			() =>
				/** @type {any} */ (window).__game.state.lobster.tileX === 2 &&
				!(/** @type {any} */ (window).__game.state.lobster.sliding),
		);
		const lobster = await page.evaluate(() => /** @type {any} */ (window).__game.state.lobster);
		expect(lobster.tileX).toBe(2);
		expect(lobster.tileY).toBe(3);
	});

	test('hold to glide: continuous slides chain without inter-tile gaps', async ({ page }) => {
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(1, 3, 'right'),
		);
		await page.keyboard.down('ArrowRight');
		await page.waitForTimeout(700); // ≥ 3 ticks at 200ms; should chain through several tiles
		await page.keyboard.up('ArrowRight');
		const lobster = await page.evaluate(() => /** @type {any} */ (window).__game.state.lobster);
		expect(lobster.tileX).toBeGreaterThanOrEqual(3);
	});

	test('walls block: holding into a wall does not advance position', async ({ page }) => {
		// Place lobster facing right next to the right wall. SS row y=5 has col 8
		// open and col 9 wall (y=3 is the right-edge door, so we use y=5 instead).
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(8, 5, 'right'),
		);
		await page.keyboard.down('ArrowRight');
		await page.waitForTimeout(500);
		await page.keyboard.up('ArrowRight');
		const lobster = await page.evaluate(() => /** @type {any} */ (window).__game.state.lobster);
		expect(lobster.tileX).toBe(8);
		expect(lobster.facing).toBe('right');
	});

	test('window blur releases held direction', async ({ page }) => {
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(1, 3, 'right'),
		);
		await page.keyboard.down('ArrowRight');
		await page.waitForTimeout(300);
		// Dispatch a blur event without releasing the key — simulates tab-switch
		await page.evaluate(() => window.dispatchEvent(new Event('blur')));
		// Wait for any in-flight slide to finish
		await page.waitForFunction(
			() => !(/** @type {any} */ (window).__game.state.lobster.sliding),
		);
		const tileXAtBlur = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.lobster.tileX,
		);
		await page.waitForTimeout(500); // would-be more glide if blur didn't clear
		const tileXAfter = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.lobster.tileX,
		);
		expect(tileXAfter).toBe(tileXAtBlur);
		await page.keyboard.up('ArrowRight'); // cleanup
	});

	test('OS key-repeat is ignored: rapid keydowns count as one press', async ({ page }) => {
		// Playwright's keyboard.press already simulates one press+release. To
		// simulate OS-level repeat we'd need raw events with `repeat: true`.
		// Instead, verify the state machine: while a direction is held, a
		// fresh keydown should be a no-op (otherwise the held timer would reset).
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(1, 3, 'right'),
		);
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.input.pressDirection('right'),
		);
		await page.waitForTimeout(120); // past 80ms threshold
		const dir1 = await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.input.getMoveDirection(performance.now()),
		);
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.input.pressDirection('right'),
		);
		// If re-press reset the timer, getMoveDirection would return null (held < threshold).
		const dir2 = await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.input.getMoveDirection(performance.now()),
		);
		expect(dir1).toBe('right');
		expect(dir2).toBe('right');
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.input.releaseDirection('right'),
		);
	});

	test('held arrow keys do not scroll the page', async ({ page }) => {
		// Force a viewport short enough that the page content overflows and
		// could scroll vertically.
		await page.setViewportSize({ width: 400, height: 500 });
		await page.locator('#game').focus();
		const scrollBefore = await page.evaluate(() => window.scrollY);
		await page.keyboard.down('ArrowDown');
		await page.waitForTimeout(400);
		const scrollDuringHold = await page.evaluate(() => window.scrollY);
		await page.keyboard.up('ArrowDown');
		expect(scrollDuringHold).toBe(scrollBefore);
	});
});
