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

	await page.locator('#type-chips .chip[data-id="brown"]').click();
	await page.locator('#outfit-chips .chip[data-id="outfit6"]').click();
	await expect(page.locator('#type-chips .chip.on')).toHaveAttribute('data-id', 'brown');

	await page.locator('#start-btn').click();
	await expect(page.locator('#station-screen')).toBeHidden();
	const look = await page.evaluate(
		() => /** @type {any} */ (window).__game.state.runners[0].look,
	);
	expect(look).toEqual({ type: 'brown', outfit: 'outfit6' });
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
	await expect(page.locator('#type-chips .chip.on')).toHaveAttribute('data-id', 'brown');
	await expect(page.locator('#outfit-chips .chip.on')).toHaveAttribute('data-id', 'outfit6');
});

test('a run: find the carrot, drop it, get it back, finish', async ({ page }) => {
	await page.goto('/rabbit-race/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	const result = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.pause();
		g.debug.begin(1234);
		const course = g.debug.course();
		const k = course.carrotSpot;

		// The right hiding place hands over the carrot.
		const spot = course.spots[k];
		g.debug.teleport(0, spot.x - 40, spot.y);
		const found = g.debug.search(k);
		const held = g.debug.carrot().at;

		// Hop straight into the next obstacle: bonk, drop it in front.
		const next = course.obstacles.findIndex((/** @type {any} */ o) => o.x0 > spot.x);
		const ob = course.obstacles[next];
		g.debug.teleport(0, ob.x0 - 30);
		g.debug.jump(0, 0, 1);
		g.debug.tick(240);
		const dropped = g.debug.carrot();

		// Grab it back and carry it over the line.
		g.debug.teleport(0, dropped.x - 20);
		const picked = g.debug.pickUp();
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

test('a dropped carrot under the bunny still picks up on tap', async ({ page }) => {
	await page.goto('/rabbit-race/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	// Stand the bunny right on top of a dropped carrot.
	const at = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.begin(1234);
		g.state.contest.carrot = { at: 'ground', x: 300, holder: -1, since: 0 };
		g.debug.teleport(0, 300);
		g.state.cam.x = 0;
		g.pause();
		return { x: 300 - g.state.cam.x, y: 440 - 14 - g.state.cam.y, view: g.state.view };
	});

	// Tap where the carrot is drawn — squarely on the bunny.
	const box = await page.locator('canvas#game').boundingBox();
	if (!box) throw new Error('no canvas');
	await page.mouse.click(
		box.x + (at.x / at.view.w) * box.width,
		box.y + (at.y / at.view.h) * box.height,
	);
	expect(
		await page.evaluate(() => /** @type {any} */ (window).__game.debug.carrot()),
	).toMatchObject({ at: 'held', holder: 0 });
	// It was a pickup, not the start of a drag-to-aim hop.
	expect(
		await page.evaluate(() => /** @type {any} */ (window).__game.state.runners[0].charge),
	).toBe(null);
});

test('tapping a bush through the bunny standing in front of it searches the bush', async ({
	page,
}) => {
	await page.goto('/rabbit-race/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	// Stand the bunny squarely in front of the first bush.
	const at = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.begin(1234);
		const spots = g.debug.course().spots;
		const k = spots.findIndex((/** @type {any} */ s) => s.kind === 'bush');
		const bush = spots[k];
		g.debug.teleport(0, bush.x);
		g.state.cam.x = bush.x - 300;
		g.pause();
		return {
			k,
			x: bush.x - g.state.cam.x,
			y: bush.y - 24 - g.state.cam.y,
			view: g.state.view,
		};
	});

	// Tap the bunny's middle — which is also the middle of the bush behind it.
	const box = await page.locator('canvas#game').boundingBox();
	if (!box) throw new Error('no canvas');
	await page.mouse.click(
		box.x + (at.x / at.view.w) * box.width,
		box.y + (at.y / at.view.h) * box.height,
	);
	expect(
		await page.evaluate(
			(k) => /** @type {any} */ (window).__game.state.contest.searched[k],
			at.k,
		),
	).toBe(true);
	// No hop came out of it either.
	expect(
		await page.evaluate(() => /** @type {any} */ (window).__game.debug.runner(0).grounded),
	).toBe(true);
});
