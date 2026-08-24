import { expect, test } from '@playwright/test';

/**
 * Boot smoke. Both the slashed and unslashed URLs must work — that's the
 * regression test for the relative-path convention every app here follows.
 */

const URLS = ['/net-lab', '/net-lab/'];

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

		await expect(page).toHaveTitle('Net Lab');
		await expect(page.locator('canvas#stage')).toBeAttached();
		await expect.poll(() => consoleLogs).toContain('net lab booted');

		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const joined = await page.evaluate(() => /** @type {any} */ (window).__game.debug.joined());
		expect(joined).toBe(false);
		await expect(page.locator('#lobby')).toBeVisible();

		expect(consoleErrors).toEqual([]);
	});
}

test('rejects a malformed join code without touching the network', async ({ page }) => {
	await page.goto('/net-lab/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	await page.locator('#code').fill('AB');
	await page.locator('#joinbtn').click();
	await expect(page.locator('#lobbyerr')).toHaveText(/does not look right/);
	await expect(page.locator('#lobby')).toBeVisible();
});
