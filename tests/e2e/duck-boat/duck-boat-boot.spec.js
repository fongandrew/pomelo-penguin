import { expect, test } from '@playwright/test';

/**
 * Boot smoke test: visiting either /duck-boat or /duck-boat/ should load the
 * index, run the entry-point module (which logs "duck boat booted"), expose
 * the window.__game hook with the intro overlay showing, and emit no console
 * errors. The trailing-slash variants must behave identically — that's the
 * regression test for the relative-path convention in index.html.
 */

const URLS = ['/duck-boat', '/duck-boat/'];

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

		await expect(page).toHaveTitle('Duck Boat');
		await expect(page.locator('canvas#game')).toBeAttached();
		await expect.poll(() => consoleLogs).toContain('duck boat booted');

		// The game hook is live; we boot to the intro card, not yet started.
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const started = await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.started(),
		);
		expect(started).toBe(false);
		await expect(page.locator('#intro')).toBeVisible();

		expect(consoleErrors).toEqual([]);
	});
}
