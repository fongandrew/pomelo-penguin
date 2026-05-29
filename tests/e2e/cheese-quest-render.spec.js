import { expect, test } from '@playwright/test';

/**
 * Phase 2 — engine boot + render verification. Reads game state via the
 * `window.__game` hook established in this phase. No pixel diffs.
 */

test.describe('Phase 2 render & loop', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		// Wait for boot to finish — main.js exposes window.__game synchronously after start().
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
	});

	test('canvas exists with master-spec dimensions', async ({ page }) => {
		const canvas = page.locator('#game');
		await expect(canvas).toBeVisible();
		await expect(canvas).toHaveAttribute('width', '640');
		await expect(canvas).toHaveAttribute('height', '640');
	});

	test('lobster spawns at the room spawn coordinates', async ({ page }) => {
		const lobster = await page.evaluate(() => /** @type {any} */ (window).__game.state.lobster);
		expect(lobster.tileX).toBe(1);
		expect(lobster.tileY).toBe(1);
		expect(lobster.facing).toBe('right');
	});

	test('tick advances over time', async ({ page }) => {
		const before = await page.evaluate(() => /** @type {any} */ (window).__game.tickCount());
		// Tick is 200ms by default; sample 600ms later → expect ≥ 2 more ticks.
		await page.waitForTimeout(600);
		const after = await page.evaluate(() => /** @type {any} */ (window).__game.tickCount());
		expect(after).toBeGreaterThan(before);
		expect(after - before).toBeGreaterThanOrEqual(2);
	});

	test('pause stops tick advancement; resume re-starts it', async ({ page }) => {
		await page.evaluate(() => /** @type {any} */ (window).__game.pause());
		const paused = await page.evaluate(() => /** @type {any} */ (window).__game.tickCount());
		await page.waitForTimeout(500);
		const stillPaused = await page.evaluate(() =>
			/** @type {any} */ (window).__game.tickCount(),
		);
		expect(stillPaused).toBe(paused);

		await page.evaluate(() => /** @type {any} */ (window).__game.resume());
		await page.waitForTimeout(500);
		const resumed = await page.evaluate(() => /** @type {any} */ (window).__game.tickCount());
		expect(resumed).toBeGreaterThan(stillPaused);
	});

	test('no console errors during the first second', async ({ page }) => {
		/** @type {string[]} */
		const errors = [];
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});
		page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

		await page.reload();
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		await page.waitForTimeout(1000);

		expect(errors).toEqual([]);
	});
});
