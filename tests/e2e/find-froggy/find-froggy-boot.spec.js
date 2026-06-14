import { expect, test } from '@playwright/test';

/**
 * Boot smoke test: visiting either /find-froggy or /find-froggy/ should load the
 * index, run the entry-point module (which logs "find froggy booted"), expose
 * the window.__game hook with a populated board, and emit no console errors.
 * The trailing-slash variants must behave identically — that's the regression
 * test for the relative-path convention in index.html.
 */

const URLS = ['/find-froggy', '/find-froggy/'];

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

		await expect(page).toHaveTitle('Find Froggy');
		await expect(page.locator('svg#scene')).toBeAttached();
		await expect.poll(() => consoleLogs).toContain('find froggy booted');

		// The hook is live and the first board has been laid out.
		await page.waitForFunction(() => /** @type {any} */ (window).__game?.debug.count() > 0);
		const remaining = await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.remaining(),
		);
		expect(remaining).toBe(3);

		expect(consoleErrors).toEqual([]);
	});
}
