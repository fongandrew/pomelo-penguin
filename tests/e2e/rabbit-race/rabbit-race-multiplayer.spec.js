import { expect, test } from '@playwright/test';

/**
 * Two real browsers racing each other through the netplay relay's Node
 * adapter (started by playwright.config.js on :8788). The lobby is driven
 * through the real buttons; the race itself through the `window.__game`
 * drivers, and every check reads game state, never pixels.
 */

const SERVER = 'http://127.0.0.1:8788';

/** @param {import('@playwright/test').Page} page */
async function boot(page, params = '') {
	await page.goto(`/rabbit-race/?server=${encodeURIComponent(SERVER)}${params}`);
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} expr
 */
function game(page, expr) {
	return page.evaluate((e) => {
		const g = /** @type {any} */ (window).__game;
		return new Function('g', `return (${e});`)(g);
	}, expr);
}

test('two friends race: lobby, shared course, carrot changes hands, one winner', async ({
	browser,
}) => {
	const one = await browser.newContext();
	const two = await browser.newContext();
	const a = await one.newPage();
	const b = await two.newPage();
	await boot(a);
	await boot(b);

	// Ada makes a room.
	await a.locator('#friend-btn').click();
	await a.locator('#host-btn').click();
	await expect(a.locator('#room-panel')).toBeVisible();
	await expect.poll(() => game(a, 'g.online.status()')).toBe('live');
	const code = await game(a, 'g.online.room()');
	expect(code).toMatch(/^[A-Z2-9]{4}$/);
	// The code lands in the URL, so the link can be shared.
	expect(new URL(a.url()).searchParams.get('room')).toBe(code);
	await expect(a.locator('#mp-start-btn')).toBeDisabled();

	// Bo picks a different bunny and joins with the code.
	await b.locator('#type-chips .chip[data-id="brown"]').click();
	await b.locator('#friend-btn').click();
	await b.locator('#code-input').fill(code.toLowerCase());
	await b.locator('#join-btn').click();
	await expect.poll(() => game(b, 'g.online.status()')).toBe('live');
	expect(await game(b, 'g.online.host()')).toBe(false);
	await expect(b.locator('#mp-start-btn')).toBeHidden();
	await expect(b.locator('#room-status')).toContainText('Waiting for');

	// Both see both bunnies in the room; only the host can start.
	await expect(a.locator('#room-players .roomplayer')).toHaveCount(2);
	await expect(b.locator('#room-players .roomplayer')).toHaveCount(2);
	await expect(a.locator('#mp-start-btn')).toBeEnabled();
	await a.locator('#mp-start-btn').click();

	for (const p of [a, b]) {
		await expect.poll(() => game(p, 'g.debug.mode()'), { timeout: 10_000 }).toBe('race');
	}
	// Same course on both screens, from the room seed alone.
	const courseA = await game(a, 'g.debug.course()');
	const courseB = await game(b, 'g.debug.course()');
	expect(courseA).toEqual(courseB);
	// Each screen has its own bunny plus the friend's.
	expect(await game(a, 'g.debug.runners().map(r => r.remote)')).toEqual([false, true]);
	expect(await game(b, 'g.debug.runners().map(r => r.remote)')).toEqual([false, true]);
	// Bo's choice of bunny reached Ada.
	await expect
		.poll(() => game(a, 'g.state.runners[1].look.type'), { timeout: 5000 })
		.toBe('brown');

	// Ada finds the carrot; Bo's screen agrees she has it.
	const found = await game(
		a,
		`(() => {
			const c = g.debug.course();
			const s = c.spots[c.carrotSpot];
			g.debug.teleport(0, s.x - 40, s.y);
			return g.debug.search(c.carrotSpot);
		})()`,
	);
	expect(found).toBe('found');
	await expect.poll(() => game(b, 'g.debug.carrot()')).toMatchObject({ at: 'held', holder: 1 });

	// Bo runs over, waits out the steal guard, and takes it.
	const ada = await game(a, 'g.debug.runner(0)');
	const adaX = ada.x;
	await game(b, `g.debug.teleport(0, ${adaX}, ${ada.y})`);
	await expect.poll(() => game(b, 'g.debug.runner(1).x'), { timeout: 5000 }).toBeCloseTo(adaX, 0);
	await b.waitForTimeout(1600);
	expect(await game(b, 'g.debug.take()')).toBe(true);
	await expect.poll(() => game(a, 'g.debug.carrot()')).toMatchObject({ at: 'held', holder: 1 });
	expect(await game(b, 'g.debug.carrot()')).toMatchObject({ at: 'held', holder: 0 });

	// Bo hops over the finish line with it: both screens end with Bo winning.
	await game(
		b,
		`(() => {
			g.debug.teleport(0, g.debug.course().finishX - 30);
			g.debug.jump(0, 0.3, 1);
		})()`,
	);
	for (const p of [a, b]) {
		await expect.poll(() => game(p, 'g.debug.mode()'), { timeout: 5000 }).toBe('done');
	}
	expect(await game(b, 'g.state.result.winner')).toBe(0);
	expect(await game(a, 'g.state.result.winner')).toBe(1);
	await expect(b.locator('#end-title')).toHaveText('You win! 🎉');
	await expect(a.locator('#end-title')).toContainText('wins!');

	// Rematch: only the host's button is live; a new race starts for both.
	await expect(b.locator('#again-btn')).toBeDisabled();
	await a.locator('#again-btn').click();
	for (const p of [a, b]) {
		await expect.poll(() => game(p, 'g.online.race()'), { timeout: 5000 }).toBe(2);
	}
	const nextA = await game(a, 'g.debug.course()');
	expect(nextA).toEqual(await game(b, 'g.debug.course()'));
	expect(nextA).not.toEqual(courseA);

	await one.close();
	await two.close();
});

test('a bad room code gives up, says so, and stays on the join panel', async ({ page }) => {
	await boot(page);
	await page.locator('#friend-btn').click();
	await page.locator('#code-input').fill('ZZZZ');
	await page.locator('#join-btn').click();
	await expect(page.locator('#lobby-err')).toContainText('Couldn’t find room ZZZZ', {
		timeout: 10_000,
	});
	await expect(page.locator('#join-panel')).toBeVisible();
	expect(await game(page, 'g.online.status()')).toBe('offline');
});
