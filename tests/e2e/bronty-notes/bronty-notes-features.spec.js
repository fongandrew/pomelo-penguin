import { expect, test } from '@playwright/test';

/**
 * Coverage for the later-spec features: the mute toggle (§10), free-play
 * practice mode with the show-staff toggle (§8), and the bass clef re-anchoring
 * the on-screen keyboard to C2–C4 (§4). All driven through the real DOM /
 * window.__game hook; no pixel assertions.
 */

test('mute button toggles the glyph and persists', async ({ page }) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	await page.evaluate(() => localStorage.clear());

	const mute = page.locator('#muteBtn');
	await expect(mute).toHaveText('🔊');
	await mute.click();
	await expect(mute).toHaveText('🔇');
	expect(await page.evaluate(() => localStorage.getItem('brontynotes_muted'))).toBe('1');

	// The setting survives a reload.
	await page.reload();
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	await expect(page.locator('#muteBtn')).toHaveText('🔇');
});

test('free play shows the practice screen and marks pressed notes on the staff', async ({
	page,
}) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	await page.locator('#startBtn').click(); // → picker
	await page.locator('#practiceBtn').click(); // → practice
	await expect(page.locator('#practice')).toBeVisible();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(4);

	// Pressing a key marks the staff (show-staff defaults on) but never scores.
	const marks = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.press(64);
		return g.state.marks.length;
	});
	expect(marks).toBe(1);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.score())).toBe(0);

	// Turning the toggle off stops the staff markers.
	await page.locator('#showStaffToggle').uncheck();
	const after = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		const before = g.state.marks.length;
		g.debug.press(67);
		return g.state.marks.length - before;
	});
	expect(after).toBe(0);

	// The clef segmented control switches free play to bass and re-anchors keys.
	await page.locator('#practiceClefSeg .seg-btn[data-clef="bass"]').click();
	await expect(page.locator('#practiceClefSeg .seg-btn[data-clef="bass"]')).toHaveClass(/active/);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.clef())).toBe('bass');
	await expect(page.locator('#keyboard [data-midi="36"]')).toBeAttached();
	await expect(page.locator('#keyboard [data-midi="84"]')).toHaveCount(0);
});

test('a bass level re-anchors the keyboard to C2–C4', async ({ page }) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	// Bass Hello is level 6.
	await page.evaluate(() => /** @type {any} */ (window).__game.debug.start(6));
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.clef())).toBe('bass');

	// The lowest white key is now C2 (midi 36); treble's C4 (60) is the top.
	await expect(page.locator('#keyboard [data-midi="36"]')).toBeAttached();
	await expect(page.locator('#keyboard [data-midi="60"]')).toBeAttached();
	await expect(page.locator('#keyboard [data-midi="84"]')).toHaveCount(0);
});
