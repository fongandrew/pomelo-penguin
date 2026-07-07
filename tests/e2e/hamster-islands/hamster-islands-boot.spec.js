import { expect, test } from '@playwright/test';

/**
 * Boot smoke test: visiting either /hamster-islands or /hamster-islands/ should
 * load the index, run the entry-point module (which logs "hamster islands
 * booted"), expose the window.__game hook in select mode with all five ocean
 * cards visible, and emit no console errors. The trailing-slash variants must
 * behave identically — that's the regression test for the relative-path
 * convention in index.html.
 */

const URLS = ['/hamster-islands', '/hamster-islands/'];

for (const url of URLS) {
	test(`boots cleanly at ${url}`, async ({ page }) => {
		/** @type {string[]} */
		const consoleErrors = [];
		/** @type {string[]} */
		const consoleLogs = [];
		page.on('console', (msg) => {
			if (msg.type() === 'error') consoleErrors.push(msg.text());
			if (msg.type() === 'log') consoleLogs.push(msg.text());
		});
		page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

		const response = await page.goto(url);
		expect(response?.status()).toBe(200);

		await expect(page).toHaveTitle('Hamster Islands');
		await expect(page.locator('canvas#game')).toBeAttached();
		await expect.poll(() => consoleLogs).toContain('hamster islands booted');

		// The game hook is live and we boot into the ocean chooser.
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const mode = await page.evaluate(() => /** @type {any} */ (window).__game.debug.mode());
		expect(mode).toBe('select');

		// The level select is open with a generated card per ocean (5 levels).
		await expect(page.locator('#select-screen')).toBeVisible();
		const cards = page.locator('#select-screen .level-card');
		await expect(cards).toHaveCount(5);
		for (const card of await cards.all()) {
			await expect(card).toBeVisible();
		}

		expect(consoleErrors).toEqual([]);
	});
}
