import { expect, test } from '@playwright/test';

/**
 * Boot smoke test: visiting either /jumpy-chick or /jumpy-chick/ should load the
 * index, run the entry-point module (which logs "jumpy chick booted"), expose
 * the window.__game hook in the menu phase, and emit no console errors. The
 * trailing-slash variants must behave identically — that's the regression test
 * for the relative-path convention in index.html.
 */

const URLS = ['/jumpy-chick', '/jumpy-chick/'];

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

		await expect(page).toHaveTitle('Jumpy Chick');
		await expect(page.locator('canvas#game')).toBeAttached();
		await expect.poll(() => consoleLogs).toContain('jumpy chick booted');

		// The game hook is live and we start in the menu (phase 0).
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const phase = await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase());
		expect(phase).toBe(0);

		expect(consoleErrors).toEqual([]);
	});
}
