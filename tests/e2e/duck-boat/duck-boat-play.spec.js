import { expect, test } from '@playwright/test';

/**
 * Gameplay smoke: drive a full shift through the window.__game debug hook
 * (teleport + deterministic ticks — no real-time steering), exercising the
 * planning map, pickups/deliveries, the shift summary, and the touch
 * virtual-stick state.
 */

/** @param {import('@playwright/test').Page} page */
async function boot(page) {
	/** @type {string[]} */
	const consoleErrors = [];
	page.on('console', (msg) => {
		if (msg.type() === 'error') consoleErrors.push(msg.text());
	});
	page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
	await page.goto('/duck-boat/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	return consoleErrors;
}

test('clocking in opens the planning map, sailing closes it', async ({ page }) => {
	const consoleErrors = await boot(page);

	// tap the intro to clock in → planning map opens, simulation paused
	await page.locator('#intro').click();
	await expect(page.locator('#mapview')).toBeVisible();
	await expect(page.locator('#maptitle')).toContainText('Shift 1');
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.paused())).toBe(true);

	// "Sail" resumes; the corner minimap replaces the big map
	await page.locator('#resume').click();
	await expect(page.locator('#mapview')).toBeHidden();
	await expect(page.locator('#minimap')).toBeVisible();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.paused())).toBe(
		false,
	);

	// the M key reopens it
	await page.keyboard.press('m');
	await expect(page.locator('#mapview')).toBeVisible();

	// the map itself keeps its taps...
	await page.locator('#bigmap').click();
	await expect(page.locator('#mapview')).toBeVisible();
	// ...and so do the size buttons
	await page.locator('#size-medium').click();
	await expect(page.locator('#mapview')).toBeVisible();
	// but tapping outside it — backdrop or the title chip — sails
	await page.locator('#maptitle').click();
	await expect(page.locator('#mapview')).toBeHidden();
	await page.keyboard.press('m');
	await page.locator('#mapview').click({ position: { x: 4, y: 4 } });
	await expect(page.locator('#mapview')).toBeHidden();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.paused())).toBe(
		false,
	);

	expect(consoleErrors).toEqual([]);
});

test('delivers every parcel and completes the shift', async ({ page }) => {
	const consoleErrors = await boot(page);

	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.begin();
		g.debug.closeMap();
		// freeze the RAF simulation so only debug.tick() moves parcels — a dock
		// can hold more than one, and idle frames would pick the rest up too
		g.pause();
	});

	const before = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		return { left: g.debug.parcelsLeft(), money: g.debug.money() };
	});
	expect(before.left).toBeGreaterThan(0);
	expect(before.money).toBe(0);

	// pick up one parcel, watch the carried count move
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		const j = g.debug.jobs().find((/** @type {any} */ x) => x.state === 'waiting');
		g.debug.teleport(j.from.x, j.from.y);
		g.debug.tick();
	});
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.carriedCount())).toBe(
		1,
	);
	// the hold shows as a 🎒 count in the HUD chip (not floating over the duck)
	await expect(page.locator('#carried')).toBeVisible();
	await expect(page.locator('#carriedval')).toHaveText('1');

	// no carry limit: keep loading up without delivering anything. Each hop
	// skips pickup docks that double as a destination for something already
	// aboard, so the run can't drop a parcel off by accident.
	const loaded = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		/** @type {(a: any, b: any) => boolean} */
		const clear = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) > 90;
		for (let guard = 0; guard < 30 && g.debug.carriedCount() < 5; guard++) {
			const jobs = g.debug.jobs();
			const aboard = jobs.filter((/** @type {any} */ j) => j.state === 'carried');
			const next = jobs.find(
				(/** @type {any} */ j) =>
					j.state === 'waiting' &&
					aboard.every((/** @type {any} */ c) => clear(c.to, j.from)),
			);
			if (!next) break;
			g.debug.teleport(next.from.x, next.from.y);
			g.debug.tick();
		}
		return g.debug.carriedCount();
	});
	expect(loaded).toBeGreaterThan(3); // more than the old 3-parcel cap
	await expect(page.locator('#carriedval')).toHaveText(String(loaded));

	// ferry everything: run the current load down first, then fetch the next
	// waiting parcel. A dock can be mailing more than one, so a fixed
	// from→to pass per job would leave some behind.
	const after = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		for (let guard = 0; guard < 400 && g.debug.parcelsLeft() > 0; guard++) {
			const jobs = g.debug.jobs();
			const next =
				jobs.find((/** @type {any} */ j) => j.state === 'carried')?.to ??
				jobs.find((/** @type {any} */ j) => j.state === 'waiting')?.from;
			if (!next) break;
			g.debug.teleport(next.x, next.y);
			g.debug.tick();
		}
		return { left: g.debug.parcelsLeft(), money: g.debug.money() };
	});
	expect(after.left).toBe(0);
	expect(after.money).toBeGreaterThan(0);

	// the summary card appears (700ms grace) and rolls the next shift
	await expect(page.locator('#summary')).toBeVisible();
	await expect(page.locator('#sumstats')).toContainText('Career total');
	await page.locator('#nextshift').click();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.shift())).toBe(2);
	await expect(page.locator('#mapview')).toBeVisible();

	expect(consoleErrors).toEqual([]);
});

test('map size buttons re-roll the shift at the new size', async ({ page }) => {
	const consoleErrors = await boot(page);
	await page.locator('#intro').click();

	await page.locator('#size-small').click();
	await expect(page.locator('#size-small')).toHaveClass(/on/);
	const jobs = await page.evaluate(() => /** @type {any} */ (window).__game.debug.jobs());
	// small worlds cap at baseJobs 6 + shift 1
	expect(jobs.length).toBeLessThanOrEqual(7);

	expect(consoleErrors).toEqual([]);
});

test('holding a pointer paddles and shows the virtual stick', async ({ page }) => {
	const consoleErrors = await boot(page);
	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.begin();
		g.debug.closeMap();
	});

	await page.mouse.move(300, 400);
	await page.mouse.down();
	await page.mouse.move(360, 380, { steps: 4 });
	const mid = await page.evaluate(() => {
		const d = /** @type {any} */ (window).__game.state.duck;
		return { paddling: d.paddling, ax: d.anchorX, ay: d.anchorY, tx: d.tx, ty: d.ty };
	});
	expect(mid.paddling).toBe(true);
	expect(mid.ax).toBe(300);
	expect(mid.ay).toBe(400);
	expect(mid.tx).toBe(360);
	expect(mid.ty).toBe(380);

	await page.mouse.up();
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.state.duck.paddling)).toBe(
		false,
	);

	expect(consoleErrors).toEqual([]);
});
