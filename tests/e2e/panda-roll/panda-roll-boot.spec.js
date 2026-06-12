import { expect, test } from '@playwright/test';

/**
 * Boot smoke test: visiting /panda-roll or /panda-roll/ should load the index,
 * run the entry module (which logs "panda roll booted"), expose the
 * window.__game hook on the title phase, and emit no console errors. The
 * trailing-slash variants must behave identically — that's the regression test
 * for the relative-path convention in index.html.
 */

const URLS = ['/panda-roll', '/panda-roll/'];

for (const url of URLS) {
	test(`boots cleanly at ${url}`, async ({ page }) => {
		/** @type {string[]} */
		const consoleErrors = [];
		/** @type {string[]} */
		const consoleLogs = [];
		page.on('console', (msg) => {
			// Third-party resources (Google Fonts) may be unreachable in
			// sandboxed CI — only our own origin's errors should fail the boot.
			const external = msg.location().url && !msg.location().url.includes('localhost');
			if (msg.type() === 'error' && !external) consoleErrors.push(msg.text());
			if (msg.type() === 'log') consoleLogs.push(msg.text());
		});
		page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

		const response = await page.goto(url);
		expect(response?.status()).toBe(200);

		await expect(page).toHaveTitle('Panda Roll');
		await expect(page.locator('canvas#cv')).toBeAttached();
		await expect.poll(() => consoleLogs).toContain('panda roll booted');

		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const phase = await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase());
		expect(phase).toBe('title');
		await expect(page.locator('#title')).toBeVisible();
		// HUD stays hidden until a run starts.
		await expect(page.locator('#hud')).toBeHidden();

		expect(consoleErrors).toEqual([]);
	});
}
