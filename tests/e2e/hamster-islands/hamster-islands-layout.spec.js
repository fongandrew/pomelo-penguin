import { expect, test } from '@playwright/test';

/**
 * Layout smokes for the landscape-phone shape: the canvas fills its stage edge
 * to edge (no letterbox gutters — the world view widens instead) and runs under
 * the floating bottom controls, dropping an item on those controls still puts
 * it back in the backpack, the one-line hint is tap-to-dismiss, and the ?
 * button holds the full instructions.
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

	// The sea runs to the bottom edge: the controls float on top of it.
	expect(canvas.y + canvas.height).toBeCloseTo(LANDSCAPE_PHONE.height, 0);
	const bar = await page.locator('.bottombar').boundingBox();
	expect(bar).not.toBeNull();
	if (bar) expect(bar.y).toBeGreaterThan(canvas.y);
});

test('dropping an item on the floating controls puts it back in the backpack', async ({ page }) => {
	await page.setViewportSize(LANDSCAPE_PHONE);
	await page.goto('/hamster-islands/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	await page.locator('.level-card').first().click();

	// Freeze physics so the plank stays where it was spawned, then work out
	// where it sits on screen (camera is at the origin, zoom 1).
	const before = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.pause();
		g.debug.spawn('plank', 300, 300);
		const r = document.querySelector('canvas')?.getBoundingClientRect();
		const s = (r?.width ?? 0) / g.state.view.w;
		return {
			count: g.debug.inv().plank,
			x: (r?.left ?? 0) + (300 - g.state.cam.x) * s,
			y: (r?.top ?? 0) + (300 - g.state.cam.y) * s,
		};
	});

	const tray = await page.locator('#tray').boundingBox();
	expect(tray).not.toBeNull();
	if (!tray) return;
	await page.mouse.move(before.x, before.y);
	await page.mouse.down();
	await page.mouse.move(tray.x + tray.width / 2, tray.y + tray.height / 2, { steps: 8 });
	await page.mouse.up();

	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.inv().plank)).toBe(
		before.count + 1,
	);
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
