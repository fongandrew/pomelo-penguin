import { expect, test } from '@playwright/test';

/**
 * Gameplay smoke test driven through the window.__game debug hook, with the
 * game's own RAF loop running (Matter physics needs real frames, so don't
 * pause): picking the Atlantic fills the tray, dropping the hamster into open
 * water soft-respawns him on the checkpoint island, landing on a farther
 * island advances the checkpoint, standing on the finish island wins and
 * chains to the Indian, and the Oceans button reopens the level select.
 */

test('an Atlantic run: respawn, checkpoint, win, next level, level select', async ({ page }) => {
	await page.goto('/hamster-islands/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	// Pick the first ocean: play mode, Atlantic, tray built from the level kit
	// (plank / short plank / crate / barrel / big crate = 5 item kinds).
	await page.locator('.level-card').first().click();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.mode())).toBe('play');
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.levelId())).toBe(
		'atlantic',
	);
	await expect(page.locator('#tray .item')).toHaveCount(5);

	// Soft respawn: teleport the hamster into open water. Within a few frames
	// the drown check puts him back on the checkpoint island (island 0 at
	// x=95) with an invulnerability blink — the run never ends.
	await page.evaluate(() => /** @type {any} */ (window).__game.debug.placeHam(350, 500));
	await expect
		.poll(
			() =>
				page.evaluate(() => {
					const g = /** @type {any} */ (window).__game;
					const h = g.debug.ham();
					return h !== null && Math.abs(h.x - 95) <= 10 && g.debug.invuln() > 0;
				}),
			{ timeout: 10_000 },
		)
		.toBe(true);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.checkpoint())).toBe(
		0,
	);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.mode())).toBe('play');

	// Checkpoint: drop the hamster just above island 1 (x from the level
	// data); landing on it records the new checkpoint.
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.placeHam(g.state.level.islands[1].x, 300);
	});
	await expect
		.poll(() => page.evaluate(() => /** @type {any} */ (window).__game.debug.checkpoint()), {
			timeout: 10_000,
		})
		.toBe(1);

	// Win: stand on the finish island. The end card slides in with a Next
	// button (not the last level, so it isn't hidden).
	await page.evaluate(() => /** @type {any} */ (window).__game.debug.perchOn(-1));
	await expect
		.poll(() => page.evaluate(() => /** @type {any} */ (window).__game.debug.mode()), {
			timeout: 10_000,
		})
		.toBe('won');
	await expect(page.locator('#end-screen')).toBeVisible();
	await expect(page.locator('#next-btn')).toBeVisible();

	// Next ocean chains straight into the Indian.
	await page.locator('#next-btn').click();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.levelId())).toBe(
		'indian',
	);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.mode())).toBe('play');

	// The Oceans button reopens the level select mid-run, and picking the last
	// card jumps to the Arctic.
	await page.locator('#map-btn').click();
	await expect(page.locator('#select-screen')).toBeVisible();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.mode())).toBe(
		'select',
	);
	await page.locator('.level-card').nth(4).click();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.levelId())).toBe(
		'arctic',
	);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.mode())).toBe('play');
});
