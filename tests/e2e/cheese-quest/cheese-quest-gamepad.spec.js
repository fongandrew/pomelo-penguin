import { expect, test } from '@playwright/test';

/**
 * Phase 9 — on-screen gamepad + responsive layout. Pointer events go through
 * the same `pressDirection` / `pressAttack` pipeline as the keyboard, so all
 * the tap-vs-hold / facing / door-through logic comes along for free.
 */

test.describe('Phase 9 gamepad', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
	});

	test('clicking a d-pad direction button moves the lobster', async ({ page }) => {
		// Place lobster facing right with a known open tile to its right.
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(2, 2, 'right'),
		);
		// First click rotates / first tap-step (facing already matches → step).
		await page.locator('[data-direction="right"]').click();
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.lobster.tileX === 3,
		);
		const lobster = await page.evaluate(() => /** @type {any} */ (window).__game.state.lobster);
		expect(lobster.tileX).toBe(3);
		expect(lobster.facing).toBe('right');
	});

	test('holding a d-pad button glides the lobster across multiple tiles', async ({ page }) => {
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(1, 3, 'right'),
		);
		const btn = page.locator('[data-direction="right"]');
		await btn.dispatchEvent('pointerdown', { pointerId: 1, button: 0 });
		await page.waitForTimeout(700); // ≥ 3 ticks at 200ms; chain should clear several tiles
		await btn.dispatchEvent('pointerup', { pointerId: 1, button: 0 });
		const tileX = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.lobster.tileX,
		);
		expect(tileX).toBeGreaterThanOrEqual(3);
	});

	test('drag-off (pointerleave) releases the held direction', async ({ page }) => {
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(1, 3, 'right'),
		);
		const btn = page.locator('[data-direction="right"]');
		await btn.dispatchEvent('pointerdown', { pointerId: 1, button: 0 });
		await page.waitForTimeout(300);
		// Drag off the dpad without lifting. Pointer routing now lives on the
		// `.dpad` container (so a press anywhere inside it — including the
		// empty corners — gets routed to the nearest direction). Releasing on
		// drag-off therefore happens at the container boundary, not the
		// button boundary.
		await page.locator('.dpad').dispatchEvent('pointerleave', { pointerId: 1 });
		// Wait for any in-flight slide to finish.
		await page.waitForFunction(
			() => !(/** @type {any} */ (window).__game.state.lobster.sliding),
		);
		const tileXAfterLeave = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.lobster.tileX,
		);
		await page.waitForTimeout(500); // would-be more glide if release didn't fire
		const tileXAfterIdle = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.lobster.tileX,
		);
		expect(tileXAfterIdle).toBe(tileXAfterLeave);
	});

	test('attack button fires an attack', async ({ page }) => {
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(2, 2, 'right'),
		);
		await page.locator('[data-action="attack"]').click();
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.lobster.attackBurstUntil > 0,
		);
		const burst = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.lobster.attackBurstUntil,
		);
		expect(burst).toBeGreaterThan(0);
	});

	test('door-through via d-pad button triggers the room transition', async ({ page }) => {
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'GG';
			g.state.currentRoom = g.state.level.rooms.GG;
			g.debug.placeLobster(0, 3, 'right'); // on GG's left-edge entry door
			g.state.lobster.justTransitioned = true;
		});
		// Press 'left' button (the through-direction). Because pressDirection's
		// through-on-door override now fires regardless of facing, this should
		// transition immediately.
		await page.locator('[data-direction="left"]').click();
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.currentRoomId === 'SS',
			null,
			{ timeout: 3000 },
		);
		const after = await page.evaluate(() => /** @type {any} */ (window).__game.state.lobster);
		expect(after.tileX).toBe(9);
		expect(after.tileY).toBe(3);
	});
});

test.describe('Phase 9 layout', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
	});

	test('wide viewport (≥1152px): d-pad left of canvas, attack right of canvas', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const dpad = await page.locator('.dpad').boundingBox();
		const canvas = await page.locator('#canvas-stage').boundingBox();
		const attack = await page.locator('.btn-attack').boundingBox();
		expect(dpad && canvas && attack).toBeTruthy();
		if (!dpad || !canvas || !attack) return;
		expect(dpad.x).toBeLessThan(canvas.x);
		expect(attack.x).toBeGreaterThan(canvas.x + canvas.width - 1);
	});

	test('wide viewport: side columns are symmetric and the attack button is centered', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const dpad = await page.locator('.dpad').boundingBox();
		const canvas = await page.locator('#canvas-stage').boundingBox();
		const attack = await page.locator('.btn-attack').boundingBox();
		expect(dpad && canvas && attack).toBeTruthy();
		if (!dpad || !canvas || !attack) return;
		// Left gap (canvas.x - dpad.right) ≈ right gap (attack.x - canvas.right + ...)
		// More directly: the dpad's center distance from canvas's left edge
		// should equal the attack's center distance from canvas's right edge,
		// since both side columns are var(--dpad-w) wide.
		const leftGap = canvas.x - (dpad.x + dpad.width / 2);
		const rightGap = attack.x + attack.width / 2 - (canvas.x + canvas.width);
		expect(Math.abs(leftGap - rightGap)).toBeLessThan(2);
	});

	test('portrait viewport: d-pad and attack stack below the canvas', async ({ page }) => {
		await page.setViewportSize({ width: 700, height: 900 });
		const dpad = await page.locator('.dpad').boundingBox();
		const canvas = await page.locator('#canvas-stage').boundingBox();
		expect(dpad && canvas).toBeTruthy();
		if (!dpad || !canvas) return;
		expect(dpad.y).toBeGreaterThan(canvas.y + canvas.height - 1);
	});

	test('landscape phone: side-by-side layout — d-pad left, attack right', async ({ page }) => {
		// Landscape orientation switches to side-by-side even on sub-1152px
		// widths so a phone held sideways gets thumb-reachable controls
		// flanking the canvas instead of crammed underneath.
		await page.setViewportSize({ width: 852, height: 393 });
		const dpad = await page.locator('.dpad').boundingBox();
		const canvas = await page.locator('#canvas-stage').boundingBox();
		const attack = await page.locator('.btn-attack').boundingBox();
		expect(dpad && canvas && attack).toBeTruthy();
		if (!dpad || !canvas || !attack) return;
		expect(dpad.x).toBeLessThan(canvas.x);
		expect(attack.x).toBeGreaterThan(canvas.x + canvas.width - 1);
		// All three fit within the viewport.
		expect(dpad.x).toBeGreaterThanOrEqual(0);
		expect(attack.x + attack.width).toBeLessThanOrEqual(852);
	});

	test('short viewport: canvas shrinks so controls stay on-screen', async ({ page }) => {
		// Regression: a 500×440 viewport (short and wide, but width <600 so
		// stacked) used to push the 640px canvas past the bottom of the
		// viewport, hiding the d-pad. Canvas now caps at `100dvh -
		// canvas-vert-budget` so HUD + controls always fit.
		await page.setViewportSize({ width: 500, height: 440 });
		const dpad = await page.locator('.dpad').boundingBox();
		const attack = await page.locator('.btn-attack').boundingBox();
		expect(dpad && attack).toBeTruthy();
		if (!dpad || !attack) return;
		expect(dpad.y + dpad.height).toBeLessThanOrEqual(440);
		expect(attack.y + attack.height).toBeLessThanOrEqual(440);
	});

	test('all gamepad buttons have aria-labels (accessibility)', async ({ page }) => {
		const dirs = ['Up', 'Down', 'Left', 'Right'];
		for (const label of dirs) {
			await expect(page.getByLabel(label, { exact: true })).toBeVisible();
		}
		await expect(page.getByLabel('Attack')).toBeVisible();
	});
});
