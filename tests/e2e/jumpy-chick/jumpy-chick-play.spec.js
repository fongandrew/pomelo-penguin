import { expect, test } from '@playwright/test';

/**
 * Gameplay smoke test driven through the window.__game debug hook: starting the
 * game flips to the PLAY phase with full lives, and ticking the simulation
 * carries the chick forward.
 */

test('starting the game advances the chick forward', async ({ page }) => {
	await page.goto('/jumpy-chick/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	// Menu → live run.
	await page.evaluate(() => /** @type {any} */ (window).__game.debug.start());
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(1);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.lives())).toBe(5);

	// Freeze the RAF loop and drive deterministic ticks.
	await page.evaluate(() => /** @type {any} */ (window).__game.pause());
	const before = await page.evaluate(() => /** @type {any} */ (window).__game.debug.chick().x);
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		for (let i = 0; i < 10; i++) g.debug.tick(0.05);
	});
	const after = await page.evaluate(() => /** @type {any} */ (window).__game.debug.chick().x);

	expect(after).toBeGreaterThan(before);
});
