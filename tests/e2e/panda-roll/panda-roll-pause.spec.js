import { expect, test } from '@playwright/test';

/**
 * Pause menu (spec §7): Esc freezes the sim and the timer, the menu offers
 * Resume / Restart / Quit, and each does what it says. Sim time is advanced
 * with deterministic debug ticks (see panda-roll-play.spec.js for why).
 */

/** @param {import('@playwright/test').Page} page */
async function startRun(page) {
	await page.goto('/panda-roll/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.start();
		for (let i = 0; i < 90; i++) g.debug.tick(1 / 60); // 1.5 sim-seconds in
	});
}

test('esc pauses, freezes the clock, and resume continues', async ({ page }) => {
	await startRun(page);
	await page.keyboard.press('Escape');
	await expect(page.locator('#pauseOverlay')).toBeVisible();

	const frozen = await page.evaluate(() => /** @type {any} */ (window).__game.debug.clock());
	expect(frozen).toBeGreaterThan(1);
	await page.waitForTimeout(500); // real frames pass; the paused sim must not
	const stillFrozen = await page.evaluate(() => /** @type {any} */ (window).__game.debug.clock());
	expect(stillFrozen).toBe(frozen);

	await page.locator('#resumeBtn').click();
	await expect(page.locator('#pauseOverlay')).toBeHidden();
	await expect
		.poll(() => page.evaluate(() => /** @type {any} */ (window).__game.debug.clock()))
		.toBeGreaterThan(frozen);
});

test('restart from pause begins a fresh run', async ({ page }) => {
	await startRun(page);
	await page.keyboard.press('Escape');
	const clock = await page.evaluate(() => /** @type {any} */ (window).__game.debug.clock());
	expect(clock).toBeGreaterThan(1);
	await page.locator('#restartBtn').click();
	await expect
		.poll(() => page.evaluate(() => /** @type {any} */ (window).__game.debug.phase()))
		.toBe('playing');
	const fresh = await page.evaluate(() => /** @type {any} */ (window).__game.debug.clock());
	expect(fresh).toBeLessThan(1);
});

test('quit to menu returns to the title screen', async ({ page }) => {
	await startRun(page);
	await page.keyboard.press('Escape');
	await page.locator('#quitBtn').click();
	await expect(page.locator('#title')).toBeVisible();
	const phase = await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase());
	expect(phase).toBe('title');
});
