import { expect, test } from '@playwright/test';

/**
 * Boot smoke test: visiting either /rabbit-race or /rabbit-race/ should load
 * the index, run the entry-point module (which logs "rabbit race booted"),
 * expose the window.__game hook with the changing station showing, and emit
 * no console errors. The trailing-slash variants must behave identically —
 * that's the regression test for the relative-path convention in index.html.
 */

const URLS = ['/rabbit-race', '/rabbit-race/'];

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

		await expect(page).toHaveTitle('Rabbit Race');
		await expect(page.locator('canvas#game')).toBeAttached();
		await expect.poll(() => consoleLogs).toContain('rabbit race booted');

		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const mode = await page.evaluate(() => /** @type {any} */ (window).__game.debug.mode());
		expect(mode).toBe('station');
		await expect(page.locator('#station-screen')).toBeVisible();
		await expect(page.locator('#type-chips .chip')).toHaveCount(3);
		await expect(page.locator('#outfit-chips .chip')).toHaveCount(7);

		expect(consoleErrors).toEqual([]);
	});
}

test('every bunny and outfit sprite is served', async ({ request }) => {
	const names = [
		'rabbit-white',
		'rabbit-brown',
		'rabbit-patches',
		...[1, 2, 3, 4, 5, 6].map((i) => `outfit${i}`),
	];
	for (const name of names) {
		const res = await request.get(`/rabbit-race/assets/${name}.png`);
		expect(res.status(), name).toBe(200);
		expect(res.headers()['content-type']).toContain('image/png');
	}
});
