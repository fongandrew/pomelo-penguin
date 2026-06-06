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

	// Start the level and freeze the loop so the test drives time deterministically.
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.pause();
		g.debug.start(1);
	});
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(1);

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
	await expect(page.locator('#resScore')).toHaveText('3');
});
