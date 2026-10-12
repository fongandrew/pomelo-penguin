import { expect, test } from '@playwright/test';

/**
 * Gameplay smokes: the changing station's picks reach the racer, the real
 * controls hop the bunny after the countdown, and a solo run driven through
 * the window.__game hook (find the carrot, bonk and drop it, pick it back
 * up, cross the line) ends on the results card.
 */

test('changing station picks carry into a race, and holding › hops', async ({ page }) => {
	await page.goto('/rabbit-race/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	await page.locator('#type-chips .chip[data-id="ginger"]').click();
	await page.locator('#outfit-chips .chip[data-id="cape"]').click();
	await expect(page.locator('#type-chips .chip.on')).toHaveAttribute('data-id', 'ginger');

	await page.locator('#solo-btn').click();
	await expect(page.locator('#station-screen')).toBeHidden();
	const look = await page.evaluate(
		() => /** @type {any} */ (window).__game.state.runners[0].look,
	);
	expect(look).toEqual({ type: 'ginger', outfit: 'cape' });
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.state.runners.length)).toBe(
		1,
	);

	await expect
		.poll(() => page.evaluate(() => /** @type {any} */ (window).__game.debug.mode()), {
			timeout: 6000,
		})
		.toBe('race');

	const box = await page.locator('#jright').boundingBox();
	if (!box) throw new Error('no hop button');
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.waitForTimeout(300);
	await page.mouse.up();
	await expect
		.poll(() => page.evaluate(() => /** @type {any} */ (window).__game.debug.runner(0).x))
		.toBeGreaterThan(160);

	// The picks survive a reload.
	await page.reload();
	await expect(page.locator('#type-chips .chip.on')).toHaveAttribute('data-id', 'ginger');
	await expect(page.locator('#outfit-chips .chip.on')).toHaveAttribute('data-id', 'cape');
});

test('a solo run: find the carrot, drop it, get it back, finish', async ({ page }) => {
	await page.goto('/rabbit-race/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	const result = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.pause();
		g.debug.begin('solo', 1234);
		const course = g.debug.course();
		const k = course.carrotSpot;

		// The right bush hands over the carrot.
		g.debug.teleport(0, course.spots[k] - 40);
		const found = g.debug.search(0, k);
		const held = g.debug.carrot().at;

		// Hop straight into the next obstacle: bonk, drop it in front.
		const next = course.obstacles.findIndex((/** @type {any} */ o) => o.x0 > course.spots[k]);
		const ob = course.obstacles[next];
		g.debug.teleport(0, ob.x0 - 30);
		g.debug.jump(0, 0, 1);
		g.debug.tick(240);
		const dropped = g.debug.carrot();

		// Grab it back and carry it over the line.
		g.debug.teleport(0, dropped.x - 20);
		const picked = g.debug.pickUp(0);
		g.debug.teleport(0, course.finishX - 30);
		g.debug.jump(0, 0.3, 1);
		g.debug.tick(240);
		return { found, held, dropped, dropAt: ob.x0 - 45, picked, mode: g.debug.mode() };
	});

	expect(result.found).toBe('found');
	expect(result.held).toBe('held');
	expect(result.dropped.at).toBe('ground');
	expect(result.dropped.x).toBe(result.dropAt);
	expect(result.picked).toBe(true);
	expect(result.mode).toBe('done');
	await expect(page.locator('#end-screen')).toBeVisible();
	await expect(page.locator('#end-title')).toHaveText('Finished! 🎉');

	await page.locator('#end-station-btn').click();
	await expect(page.locator('#station-screen')).toBeVisible();
});
