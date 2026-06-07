import { expect, test } from '@playwright/test';

/**
 * Gameplay smoke via the window.__game hook: start a run, drive the clock to
 * each leaf and press the right note, and confirm the score climbs and the song
 * ends on the results screen. Pausing freezes the simulation so the test owns
 * the clock (no RAF races). We inspect state, never pixels (per the repo's
 * canvas-testing convention).
 */

test('a correct play scores notes and reaches the results screen', async ({ page }) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	// Timed mode, frozen loop so the test drives the clock deterministically.
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.pause();
		g.debug.setMode('time');
		g.debug.start(1);
	});
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(1);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.mode())).toBe('time');

	// Hit the first three leaves dead-on the beat.
	const scoreAfterThree = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		const leaves = g.state.leaves;
		for (let i = 0; i < 3; i++) {
			g.debug.setClock(leaves[i].tAtLine);
			g.debug.press(leaves[i].midi);
		}
		return g.debug.score();
	});
	expect(scoreAfterThree).toBe(3);
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.streak())).toBe(3);

	// A wrong note on the next leaf breaks the streak but not the score.
	const afterWrong = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		const leaf = g.state.leaves[3];
		g.debug.setClock(leaf.tAtLine);
		const wrong = leaf.midi === 60 ? 62 : 60;
		g.debug.press(wrong);
		return { score: g.debug.score(), streak: g.debug.streak() };
	});
	expect(afterWrong).toEqual({ score: 3, streak: 0 });

	// Jump the clock past the end and tick once → results screen.
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		const last = Math.max(...g.state.leaves.map((/** @type {any} */ l) => l.tAtLine));
		g.debug.setClock(last + 100);
		g.debug.tick(0.016);
	});
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(2);
	await expect(page.locator('#results')).toBeVisible();
	const total = await page.evaluate(() => /** @type {any} */ (window).__game.state.leaves.length);
	await expect(page.locator('#resScore')).toHaveText(`3 / ${total}`);
});

test('turn mode is the default and waits for the right key, no clock', async ({ page }) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	await page.evaluate(() => localStorage.clear());

	// The picker (home screen) shows turn mode selected by default.
	await expect(page.locator('#modeSeg .seg-btn[data-mode="turn"]')).toHaveClass(/active/);

	// Play the whole song by pressing the right notes in order — no time passes.
	const result = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.pause();
		g.debug.start(1);
		const leaves = g.state.leaves.slice();
		// A long idle tick must not miss anything in turn mode.
		g.debug.tick(10);
		const stillPending = g.state.leaves.every((/** @type {any} */ l) => l.state === 'pending');
		for (const leaf of leaves) g.debug.press(leaf.midi);
		return { stillPending, score: g.debug.score(), index: g.debug.currentIndex() };
	});
	expect(result.stillPending).toBe(true);
	expect(result.score).toBe(result.index);
	expect(result.score).toBeGreaterThan(0);

	// A couple of ticks past the final note → results.
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.tick(0.016);
		g.debug.tick(1);
	});
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(2);
});
