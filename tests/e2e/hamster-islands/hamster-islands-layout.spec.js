import { expect, test } from '@playwright/test';

/**
 * Layout smokes for the landscape-phone shape: the canvas fills its stage edge
 * to edge (no letterbox gutters — the world view widens instead), the one-line
 * hint is tap-to-dismiss, and the ? button holds the full instructions.
 */

const LANDSCAPE_PHONE = { width: 844, height: 390 };

test('the canvas fills the stage on a landscape phone', async ({ page }) => {
	await page.setViewportSize(LANDSCAPE_PHONE);
	await page.goto('/hamster-islands/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	await page.locator('.level-card').first().click();

	const stage = await /** @type {import('@playwright/test').Locator} */ (
		page.locator('.stage')
	).boundingBox();
	const canvas = await page.locator('canvas#game').boundingBox();
	expect(stage).not.toBeNull();
	expect(canvas).not.toBeNull();
	if (!stage || !canvas) return;
	expect(Math.abs(canvas.width - stage.width)).toBeLessThanOrEqual(1);
	expect(Math.abs(canvas.height - stage.height)).toBeLessThanOrEqual(1);
	// Wider box than 1100×600 → the view window widens rather than guttering.
	const view = await page.evaluate(() => /** @type {any} */ (window).__game.state.view);
	expect(view.w).toBeGreaterThan(1100);
	expect(view.h).toBeCloseTo(600, 0);
});

test('the hint is a dismissible one-liner and ? reopens the full help', async ({ page }) => {
	await page.setViewportSize(LANDSCAPE_PHONE);
	await page.goto('/hamster-islands/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	// Hidden behind the ocean chooser, shown once a level starts.
	const hint = page.locator('#hint');
	await expect(hint).toHaveClass(/gone/);
	await page.locator('.level-card').first().click();
	await expect(hint).not.toHaveClass(/gone/);

	// It stays out of the play area: one short line near the top.
	const box = await hint.boundingBox();
	expect(box).not.toBeNull();
	if (box) expect(box.height).toBeLessThan(48);

	// Tapping it dismisses it.
	await hint.click();
	await expect(hint).toHaveClass(/gone/);

	// The ? button holds the long-form instructions.
	await expect(page.locator('#help-screen')).toBeHidden();
	await page.locator('#help-btn').click();
	await expect(page.locator('#help-screen')).toBeVisible();
	await expect(page.locator('#help-screen .help-list li')).toHaveCount(4);
	await page.locator('#help-close').click();
	await expect(page.locator('#help-screen')).toBeHidden();
});
