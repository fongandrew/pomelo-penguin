import { expect, test } from '@playwright/test';

/**
 * Level-select flow through the real DOM: the song picker IS the home screen
 * (no separate Play step) and renders one always-open card per level (no lock
 * gating). Tapping any card starts that level — including a later/bass one
 * directly — and the in-game back button returns to the picker.
 */

test('boots into the picker with every level open and pickable', async ({ page }) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	await page.evaluate(() => localStorage.clear());

	// The picker is the home screen — no intermediate Play button.
	await expect(page.locator('#levelSelect')).toBeVisible();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(3);

	const cards = page.locator('#levelGrid .level-card');
	const total = await cards.count();
	expect(total).toBeGreaterThanOrEqual(8);
	// Nothing is locked.
	await expect(page.locator('#levelGrid .level-card.locked')).toHaveCount(0);

	// Any card starts its level — pick a later bass one (level 6).
	await page.locator('#levelGrid .level-card[data-level="6"]').click();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(1);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.clef())).toBe('bass');
});

test('the in-game back button returns to the picker', async ({ page }) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	// Start a level; the back button appears.
	await page.locator('#levelGrid .level-card[data-level="1"]').click();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(1);
	await expect(page.locator('#backBtn')).toBeVisible();

	// Back → picker, and the back button hides again.
	await page.locator('#backBtn').click();
	await expect(page.locator('#levelSelect')).toBeVisible();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(3);
	await expect(page.locator('#backBtn')).toBeHidden();
});
