import { expect, test } from '@playwright/test';

/**
 * Level-select flow through the real DOM: the title "Play" opens the picker,
 * which renders one card per level with later levels locked on a fresh save.
 * Tapping the unlocked card starts that level. Clearing it (driven via the test
 * hook) unlocks the next, which then shows up unlocked on a return visit.
 */

test('title opens the picker; only level 1 is unlocked on a fresh save', async ({ page }) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	await page.evaluate(() => localStorage.clear());

	await page.locator('#startBtn').click();
	await expect(page.locator('#levelSelect')).toBeVisible();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(3);

	const cards = page.locator('#levelGrid .level-card');
	const total = await cards.count();
	expect(total).toBeGreaterThanOrEqual(8);
	// On a fresh save everything but level 1 is locked.
	await expect(page.locator('#levelGrid .level-card.locked')).toHaveCount(total - 1);

	// The one unlocked card starts its level.
	await page.locator('#levelGrid .level-card:not(.locked)').click();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(1);
});

test('clearing a level unlocks the next one', async ({ page }) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	await page.evaluate(() => localStorage.clear());

	// Play level 1 to the end via the hook → unlocks level 2.
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.pause();
		g.debug.start(1);
		const last = Math.max(...g.state.leaves.map((/** @type {any} */ l) => l.tAtLine));
		g.debug.setClock(last + 100);
		g.debug.tick(0.016);
	});
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(2);
	await expect(page.locator('#resUnlock')).toBeVisible();

	// Back to the picker → level 2 is now unlocked (one fewer locked card).
	await page.locator('#levelsBtn').click();
	await expect(page.locator('#levelSelect')).toBeVisible();
	const total = await page.locator('#levelGrid .level-card').count();
	await expect(page.locator('#levelGrid .level-card.locked')).toHaveCount(total - 2);
});
