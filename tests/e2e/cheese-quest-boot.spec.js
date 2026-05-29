import { expect, test } from '@playwright/test';

/**
 * Phase 1 boot smoke test: visiting either /cheese-quest or /cheese-quest/
 * should load the index, run the entry-point script, log "cheese quest booted",
 * and emit no console errors. The trailing-slash variants must behave identically
 * — that's the regression test for the absolute-path convention in index.html.
 */

const URLS = ['/cheese-quest', '/cheese-quest/'];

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

		await expect(page).toHaveTitle('Cheese Quest');

		// Wait for the module script to actually execute. The entry-point logs
		// "cheese quest booted" — its presence proves the script URL resolved
		// (catches the missing-trailing-slash bug) and the module evaluated.
		await expect.poll(() => consoleLogs).toContain('cheese quest booted');

		expect(consoleErrors).toEqual([]);
	});
}
