import { expect, test } from '@playwright/test';

/**
 * Two real browsers, one real room, real WebSockets through the Node adapter.
 *
 * This is the suite that earns its keep: everything else tests the engine's
 * parts in isolation, and this is where rejoin snapping, contested rollback and
 * presence handling either work end to end or don't. State is read through
 * `window.__game` — no canvas pixel diffs, per the repo conventions.
 */

const SERVER = 'http://127.0.0.1:8788';

/** @param {import('@playwright/test').Page} page */
async function boot(page, params = '') {
	await page.goto(`/net-lab/?server=${encodeURIComponent(SERVER)}${params}`);
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
}

/** @param {import('@playwright/test').Page} page @param {string} name */
async function host(page, name) {
	await page.locator('#name').fill(name);
	await page.locator('#host').click();
	await page.waitForFunction(() => /** @type {any} */ (window).__game.debug.joined() === true, {
		timeout: 10_000,
	});
	return page.evaluate(() => /** @type {any} */ (window).__game.debug.room());
}

/** @param {import('@playwright/test').Page} page @param {string} code @param {string} name */
async function join(page, code, name) {
	await page.locator('#name').fill(name);
	await page.locator('#code').fill(code);
	await page.locator('#joinbtn').click();
	await page.waitForFunction(() => /** @type {any} */ (window).__game.debug.joined() === true, {
		timeout: 10_000,
	});
}

test.describe('two clients in one room', () => {
	test('assigns distinct slots and agrees on the seed', async ({ browser }) => {
		const one = await browser.newContext();
		const two = await browser.newContext();
		const a = await one.newPage();
		const b = await two.newPage();
		await boot(a);
		await boot(b);

		const code = await host(a, 'Ada');
		expect(code).toMatch(/^[A-Z2-9]{4}$/);
		await join(b, code, 'Bo');

		const slotA = await a.evaluate(() => /** @type {any} */ (window).__game.debug.slot());
		const slotB = await b.evaluate(() => /** @type {any} */ (window).__game.debug.slot());
		expect(slotA).toBe(0);
		expect(slotB).toBe(1);

		// Seed-derived state: both clients must lay out the identical board from
		// the seed alone, with nothing about coin positions crossing the wire.
		const seedA = await a.evaluate(() => /** @type {any} */ (window).__game.debug.seed());
		const seedB = await b.evaluate(() => /** @type {any} */ (window).__game.debug.seed());
		expect(seedA).toBe(seedB);

		const coinsA = await a.evaluate(() =>
			/** @type {any} */ (window).__game.state.coins.map((/** @type {any} */ c) => [
				c.x,
				c.y,
			]),
		);
		const coinsB = await b.evaluate(() =>
			/** @type {any} */ (window).__game.state.coins.map((/** @type {any} */ c) => [
				c.x,
				c.y,
			]),
		);
		expect(coinsA).toEqual(coinsB);

		await one.close();
		await two.close();
	});

	test('sees the other player appear and their owned state arrive', async ({ browser }) => {
		const one = await browser.newContext();
		const two = await browser.newContext();
		const a = await one.newPage();
		const b = await two.newPage();
		await boot(a);
		await boot(b);

		const code = await host(a, 'Ada');
		await join(b, code, 'Bo');

		await a.waitForFunction(
			() => /** @type {any} */ (window).__game.debug.players().length === 2,
			{
				timeout: 10_000,
			},
		);

		await b.evaluate(() => /** @type {any} */ (window).__game.drivers.moveTo(250, 750));
		// A's buffer should fill with B's dot, arriving as snapshots at 20Hz.
		await a.waitForFunction(
			() => /** @type {any} */ (window).__game.debug.remoteSlots().includes(1),
			{
				timeout: 10_000,
			},
		);

		const sample = await a.evaluate(() => {
			const game = /** @type {any} */ (window).__game;
			return game.remote.sample(1, game.state.net.serverNow());
		});
		expect(sample).not.toBeNull();
		// Rendered ~120ms behind, so it converges toward the target rather than
		// landing on it instantly.
		expect(sample.value.x).toBeGreaterThan(0);
		expect(sample.value.x).toBeLessThanOrEqual(1000);

		await one.close();
		await two.close();
	});

	test('resolves a contested coin to exactly one winner on both screens', async ({ browser }) => {
		const one = await browser.newContext();
		const two = await browser.newContext();
		const a = await one.newPage();
		const b = await two.newPage();
		await boot(a);
		await boot(b);

		const code = await host(a, 'Ada');
		await join(b, code, 'Bo');
		await a.waitForFunction(
			() => /** @type {any} */ (window).__game.debug.players().length === 2,
		);

		// Both grab coin 0 as close to simultaneously as two browsers allow. The
		// server's order decides; the loser rolls back.
		await Promise.all([
			a.evaluate(() => /** @type {any} */ (window).__game.drivers.grab(0)),
			b.evaluate(() => /** @type {any} */ (window).__game.drivers.grab(0)),
		]);

		/** @param {import('@playwright/test').Page} page */
		const settled = (page) =>
			page.waitForFunction(
				() => {
					const coins = /** @type {any} */ (window).__game.debug.coins();
					return coins[0].takenBy !== -1;
				},
				{ timeout: 10_000 },
			);
		await Promise.all([settled(a), settled(b)]);

		const ownerA = await a.evaluate(
			() => /** @type {any} */ (window).__game.debug.coins()[0].takenBy,
		);
		const ownerB = await b.evaluate(
			() => /** @type {any} */ (window).__game.debug.coins()[0].takenBy,
		);

		// The whole contract in one assertion: both screens name the same winner.
		expect(ownerA).toBe(ownerB);
		expect([0, 1]).toContain(ownerA);

		await one.close();
		await two.close();
	});

	test('a late joiner is caught up with coins already taken', async ({ browser }) => {
		const one = await browser.newContext();
		const two = await browser.newContext();
		const a = await one.newPage();
		const b = await two.newPage();
		await boot(a);
		await boot(b);

		const code = await host(a, 'Ada');
		await a.evaluate(() => /** @type {any} */ (window).__game.drivers.grab(2));
		await a.waitForFunction(
			() => /** @type {any} */ (window).__game.debug.coins()[2].takenBy === 0,
			{
				timeout: 10_000,
			},
		);

		await join(b, code, 'Late');
		// The event tail replayed on join is what tells the newcomer coin 2 is gone.
		await b.waitForFunction(
			() => /** @type {any} */ (window).__game.debug.coins()[2].takenBy === 0,
			{
				timeout: 10_000,
			},
		);

		await one.close();
		await two.close();
	});

	// The server needs LIVENESS_MS plus an alarm tick to notice a socket that
	// died without a close frame, so this one is allowed longer than the default.
	test.setTimeout(90_000);
	test('holds the slot across a reconnect and marks the drop meanwhile', async ({ browser }) => {
		const one = await browser.newContext();
		const two = await browser.newContext();
		const a = await one.newPage();
		const b = await two.newPage();
		await boot(a);
		await boot(b);

		const code = await host(a, 'Ada');
		await join(b, code, 'Bo');
		await a.waitForFunction(
			() => /** @type {any} */ (window).__game.debug.players().length === 2,
		);

		const slotBefore = await b.evaluate(() => /** @type {any} */ (window).__game.debug.slot());

		// Drop B's socket the way a tunnel does — without a clean close.
		await two.setOffline(true);
		await a.waitForFunction(
			() => {
				const players = /** @type {any} */ (window).__game.debug.players();
				return players.some(
					(/** @type {any} */ p) => p.slot === 1 && p.connected === false,
				);
			},
			{ timeout: 40_000 },
		);

		await two.setOffline(false);
		// The client reconnects on its own; the reconnect token puts it back in
		// the same slot rather than handing it a new car.
		await b.waitForFunction(
			() => /** @type {any} */ (window).__game.debug.status() === 'live',
			{
				timeout: 20_000,
			},
		);
		const slotAfter = await b.evaluate(() => /** @type {any} */ (window).__game.debug.slot());
		expect(slotAfter).toBe(slotBefore);

		await one.close();
		await two.close();
	});
});
