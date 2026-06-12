import { expect, test } from '@playwright/test';

/**
 * Gameplay smokes, driven through the window.__game hook (game state, not
 * pixels, per repo convention). Sim time is driven deterministically with
 * `debug.tick()` rather than wall-clock waits — under software WebGL the RAF
 * loop can run far below 60fps, so real-time waits are unreliable.
 */

/** @param {import('@playwright/test').Page} page */
async function boot(page) {
	await page.goto('/panda-roll/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
}

/**
 * Drive n deterministic sim ticks of 1/60s.
 *
 * @param {import('@playwright/test').Page} page
 * @param {number} n
 */
async function ticks(page, n) {
	await page.evaluate((count) => {
		const g = /** @type {any} */ (window).__game;
		for (let i = 0; i < count; i++) g.debug.tick(1 / 60);
	}, n);
}

test('gravity rolls the panda downhill and the clock runs', async ({ page }) => {
	await boot(page);
	await page.evaluate(() => /** @type {any} */ (window).__game.debug.start());
	await expect
		.poll(() => page.evaluate(() => /** @type {any} */ (window).__game.debug.phase()))
		.toBe('playing');
	await expect(page.locator('#hud')).toBeVisible();

	const before = await page.evaluate(() => /** @type {any} */ (window).__game.debug.pos());
	await ticks(page, 180); // 3 sim-seconds
	const after = await page.evaluate(() => /** @type {any} */ (window).__game.debug.pos());
	expect(after.z).toBeGreaterThan(before.z + 2);
	const speed = await page.evaluate(() => /** @type {any} */ (window).__game.debug.speed());
	expect(speed).toBeGreaterThan(2);
	const clock = await page.evaluate(() => /** @type {any} */ (window).__game.debug.clock());
	expect(clock).toBeGreaterThanOrEqual(3);
});

test('keyboard steering moves the panda laterally', async ({ page }) => {
	await boot(page);
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.start();
		g.debug.setPanda({ vz: 12 });
	});
	await page.keyboard.down('ArrowRight');
	await ticks(page, 60);
	await page.keyboard.up('ArrowRight');
	const pos = await page.evaluate(() => /** @type {any} */ (window).__game.debug.pos());
	// Screen-right is world -x (the camera chases along +z).
	expect(pos.x).toBeLessThan(-0.5);
});

test('space charges and releasing launches a jump', async ({ page }) => {
	await boot(page);
	await page.evaluate(() => /** @type {any} */ (window).__game.debug.start());
	// First Space press on title/finished starts a run, so start first, then hold.
	await page.keyboard.down('Space');
	await ticks(page, 60); // a sim-second of squashing
	const charge = await page.evaluate(() => /** @type {any} */ (window).__game.state.panda.charge);
	expect(charge).toBeGreaterThan(0.5);
	await page.keyboard.up('Space');
	await ticks(page, 5);
	const panda = await page.evaluate(() => /** @type {any} */ (window).__game.state.panda);
	expect(panda.grounded).toBe(false);
	expect(panda.vy).toBeGreaterThan(2);
});

test('shift untucks into a glide mid-air', async ({ page }) => {
	await boot(page);
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.start();
		g.debug.setPanda({ grounded: false, y: 30, vy: 0 });
	});
	await page.keyboard.press('ShiftLeft');
	await ticks(page, 2);
	const form = await page.evaluate(() => /** @type {any} */ (window).__game.state.panda.form);
	expect(form).toBe('glide');
});

test('crossing the finish line shows the breakdown and retry works', async ({ page }) => {
	await boot(page);
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.start();
		g.debug.warpTo(g.state.course.finishZ - 4);
		g.debug.setPanda({ vz: 18 });
	});
	await ticks(page, 60);
	const phase = await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase());
	expect(phase).toBe('finished');

	const result = await page.evaluate(() => /** @type {any} */ (window).__game.debug.result());
	expect(result.total).toBeGreaterThanOrEqual(0);
	expect(result.total).toBe(
		result.collectibles + result.comboBonus + result.timeBonus + result.airBonus,
	);

	await expect(page.locator('#results')).toBeVisible();
	await expect(page.locator('#resTotal')).toHaveText(String(result.total));

	await page.locator('#retryBtn').click();
	await expect
		.poll(() => page.evaluate(() => /** @type {any} */ (window).__game.debug.phase()))
		.toBe('playing');
	const clock = await page.evaluate(() => /** @type {any} */ (window).__game.debug.clock());
	expect(clock).toBeLessThan(3);
	await expect(page.locator('#results')).toBeHidden();
});

test('collectibles bank score through the live HUD', async ({ page }) => {
	await boot(page);
	await page.evaluate(() => /** @type {any} */ (window).__game.debug.start());
	// Roll through the intro fruit line (10 sim-seconds is plenty).
	await ticks(page, 600);
	const collected = await page.evaluate(() =>
		/** @type {any} */ (window).__game.debug.collectedCount(),
	);
	expect(collected).toBeGreaterThan(0);
	// The HUD redraws on the next animation frame.
	await expect
		.poll(async () => Number(await page.locator('#scoreVal').textContent()), {
			timeout: 10000,
		})
		.toBeGreaterThan(0);
});
