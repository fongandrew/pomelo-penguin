import { expect, test } from '@playwright/test';

/**
 * Gameplay smoke test driven through the window.__game debug hook: finding all
 * three babies raises the found count to 3 and pops the win overlay, and a new
 * pond resets the round.
 */

test('finding all three babies wins the round', async ({ page }) => {
	await page.goto('/find-froggy/');
	await page.waitForFunction(() => /** @type {any} */ (window).__game?.debug.count() > 0);

	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.found())).toBe(0);

	// Tap each remaining target via the hook.
	for (let i = 0; i < 3; i++) {
		const ok = await page.evaluate(() => /** @type {any} */ (window).__game.debug.tapTarget());
		expect(ok).toBe(true);
	}

	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.found())).toBe(3);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.remaining())).toBe(0);

	// The win overlay appears after the celebration delay.
	await expect
		.poll(() => page.evaluate(() => document.getElementById('win')?.classList.contains('show')))
		.toBe(true);

	// No more targets to tap once the round is won.
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.tapTarget())).toBe(
		false,
	);
});

test('a new pond resets the round and re-hides the win overlay', async ({ page }) => {
	await page.goto('/find-froggy/');
	await page.waitForFunction(() => /** @type {any} */ (window).__game?.debug.count() > 0);

	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		for (let i = 0; i < 3; i++) g.debug.tapTarget();
	});
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.found())).toBe(3);

	await page.evaluate(() => /** @type {any} */ (window).__game.debug.newGame());

	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.found())).toBe(0);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.remaining())).toBe(3);
	expect(
		await page.evaluate(() => document.getElementById('win')?.classList.contains('show')),
	).toBe(false);
});

test('zoom controls change the world scale', async ({ page }) => {
	await page.goto('/find-froggy/');
	await page.waitForFunction(() => /** @type {any} */ (window).__game?.debug.count() > 0);

	const before = await page.evaluate(() => /** @type {any} */ (window).__game.debug.scale());
	await page.evaluate(() => /** @type {any} */ (window).__game.debug.setZoom(2));
	const after = await page.evaluate(() => /** @type {any} */ (window).__game.debug.scale());
	expect(after).toBeGreaterThan(before);
	expect(after).toBe(2);
});
