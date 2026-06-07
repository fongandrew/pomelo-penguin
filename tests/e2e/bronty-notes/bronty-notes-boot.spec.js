import { expect, test } from '@playwright/test';

/**
 * Boot smoke test: visiting either /bronty-notes or /bronty-notes/ should load
 * the index, run the entry-point module (which logs "bronty notes booted"),
 * expose the window.__game hook in the menu phase, build the on-screen keyboard,
 * and emit no console errors. The trailing-slash variants must behave identically
 * — that's the regression test for the relative-path convention in index.html.
 */

const URLS = ['/bronty-notes', '/bronty-notes/'];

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

		await expect(page).toHaveTitle('Bronty Notes');
		await expect(page.locator('canvas#cv')).toBeAttached();
		await expect.poll(() => consoleLogs).toContain('bronty notes booted');

		// The game hook is live and we boot straight into the song picker (phase 3).
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const phase = await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase());
		expect(phase).toBe(3);
		await expect(page.locator('#levelSelect')).toBeVisible();

		// The two-octave keyboard is built (15 white + 10 black = 25 keys).
		await expect(page.locator('#keyboard [data-midi]')).toHaveCount(25);

		expect(consoleErrors).toEqual([]);
	});
}
