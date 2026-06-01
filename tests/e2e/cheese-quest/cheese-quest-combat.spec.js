import { expect, test } from '@playwright/test';

/**
 * Phase 6 — melee, jellyfish patrol, hearts, damage, respawn, heart drops.
 */

test.describe('Phase 6 combat', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
	});

	test('HUD shows full hearts row at boot', async ({ page }) => {
		const hearts = await page.locator('#hud-hearts').textContent();
		// 3 red hearts, 0 outline; emoji length is variable, just check the regex.
		expect(hearts).toMatch(/^❤️❤️❤️$/);
	});

	test('melee kills a jellyfish on the tile in front of the lobster', async ({ page }) => {
		// start has a jellyfish at (4, 7). Place lobster at (3, 7) facing right.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.debug.placeLobster(3, 7, 'right');
			g.debug.stubRng(0.9); // no heart drop
		});
		const before = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.activeEnemies.length,
		);
		await page.keyboard.press('Space');
		await page.waitForFunction(
			(b) => /** @type {any} */ (window).__game.state.activeEnemies.length === b - 1,
			before,
		);
		const after = await page.evaluate(() => ({
			defeated: /** @type {any} */ (window).__game.state.defeatedEnemies.size,
			burst: /** @type {any} */ (window).__game.state.lobster.attackBurstUntil,
		}));
		expect(after.defeated).toBe(1);
		expect(after.burst).toBeGreaterThan(0);
	});

	test('cooldown enforces 350ms between attacks', async ({ page }) => {
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(2, 2, 'right'),
		);
		await page.keyboard.press('Space');
		// Wait for the first attack to register (cooldown becomes non-zero).
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.lobster.attackCooldownUntil > 0,
		);
		const t1 = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.lobster.attackCooldownUntil,
		);
		// Immediately press again — should not reset since cooldown is active.
		await page.keyboard.press('Space');
		await page.waitForTimeout(50);
		const t2 = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.lobster.attackCooldownUntil,
		);
		// Same cooldown end time (the second attack was rejected).
		expect(t2).toBe(t1);
	});

	test('heart drops with stubbed RNG: drops on 0.1, no drop on 0.9', async ({ page }) => {
		// Drop case
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.debug.stubRng(0.1);
			g.debug.placeLobster(3, 7, 'right');
		});
		await page.keyboard.press('Space');
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.heartDrops.size === 1,
		);
		const dropKeys = await page.evaluate(() =>
			Array.from(/** @type {any} */ (window).__game.state.heartDrops),
		);
		expect(dropKeys).toContain('SS:4:7');

		// No drop case (use the garden jellyfish at row 7).
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.debug.stubRng(0.9);
			// Force a fresh jellyfish to hit
			g.state.defeatedEnemies.clear();
			g.debug.refreshEnemies();
			const heartsBefore = g.state.heartDrops.size;
			g.debug.placeLobster(3, 7, 'right');
			return heartsBefore;
		});
		// Wait for cooldown to expire
		await page.waitForTimeout(400);
		const heartsBefore = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.heartDrops.size,
		);
		await page.keyboard.press('Space');
		await page.waitForTimeout(100);
		const heartsAfter = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.heartDrops.size,
		);
		expect(heartsAfter).toBe(heartsBefore); // unchanged
	});

	test('walking onto a heart drop restores hearts', async ({ page }) => {
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.debug.setHearts(1);
			g.state.heartDrops.add('SS:5:5');
			g.debug.placeLobster(4, 5, 'right');
		});
		await page.keyboard.press('ArrowRight');
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.lobster.hearts === 2,
		);
		const dropsLeft = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.heartDrops.size,
		);
		expect(dropsLeft).toBe(0);
	});

	test('contact with jellyfish costs 1 heart and grants invuln window', async ({ page }) => {
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.debug.setHearts(3);
			// Place lobster ON the jellyfish's tile (4, 7) — slide-complete will trigger collision.
			// Move lobster to (3, 7), then step onto (4, 7).
			g.debug.placeLobster(3, 7, 'right');
		});
		await page.keyboard.press('ArrowRight');
		// Damage applies on slide-complete onto (4, 7) and then triggers a 1-tile
		// knockback slide back to (3, 7); waiting for hearts==2 + sliding==false
		// captures both: the hit landed AND the recoil animation is finished.
		await page.waitForFunction(() => {
			const g = /** @type {any} */ (window).__game;
			return g.state.lobster.hearts === 2 && !g.state.lobster.sliding;
		});
		const after = await page.evaluate(() => /** @type {any} */ (window).__game.state.lobster);
		expect(after.hearts).toBe(2);
		expect(after.invulnUntil).toBeGreaterThan(0);
		expect(after.lastHitAt).toBeGreaterThan(0);
		// Knockback should have pushed back from (4, 7) to (3, 7).
		expect(after.tileX).toBe(3);
		expect(after.tileY).toBe(7);
	});

	test('zero hearts respawns at level spawn with full pool', async ({ page }) => {
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.lobster.maxHearts = 3;
			g.debug.setHearts(1);
			g.debug.placeLobster(3, 7, 'right');
		});
		await page.keyboard.press('ArrowRight'); // step onto jellyfish at (4, 7) → damage → 0 → respawn
		await page.waitForFunction(() => {
			const g = /** @type {any} */ (window).__game;
			return (
				g.state.currentRoomId === 'SS' &&
				g.state.lobster.tileX === 1 &&
				g.state.lobster.tileY === 1
			);
		});
		const after = await page.evaluate(() => /** @type {any} */ (window).__game.state.lobster);
		expect(after.hearts).toBe(3);
	});

	test('defeated jellyfish stays defeated across room re-entry', async ({ page }) => {
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.debug.stubRng(0.9);
			g.debug.placeLobster(3, 7, 'right');
		});
		await page.keyboard.press('Space');
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.defeatedEnemies.size === 1,
		);

		// Switch to garden, then back to start.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'GG';
			g.state.currentRoom = g.state.level.rooms.GG;
			g.debug.refreshEnemies();
		});
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'SS';
			g.state.currentRoom = g.state.level.rooms.SS;
			g.debug.refreshEnemies();
		});
		const enemiesInStart = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return g.state.activeEnemies.map((/** @type {any} */ e) => `${e.tileX},${e.tileY}`);
		});
		expect(enemiesInStart).not.toContain('4,7'); // the killed jellyfish stays gone
	});

	test('death pauses the game on a Bousey dialogue; respawn fires only after dismiss', async ({
		page,
	}) => {
		// `?dialogue=off` clears dialogueDb in main.js, so re-load the dialogue
		// file and re-enable triggers for this test. The dynamic import uses
		// an absolute browser path; tsc doesn't resolve those, hence the
		// suppress.
		await page.evaluate(async () => {
			const g = /** @type {any} */ (window).__game;
			const text = await (await fetch('/cheese-quest/levels/dialogue.txt')).text();
			const mod = /** @type {any} */ (
				// @ts-ignore — runtime URL, not a file-system path tsc can resolve.
				await import('/cheese-quest/src/dialogue.js')
			);
			g.state.dialogueDb = mod.parseDialogue(text);
			g.state.flags = { intro_seen: true, first_rock_seen: true };
		});

		// Park the lobster in a non-spawn room with 1 heart, then sit on a
		// jellyfish tile to take the killing hit.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.currentRoomId = 'GG';
			g.state.currentRoom = g.state.level.rooms.GG;
			g.debug.refreshEnemies();
			g.state.lobster.hearts = 1;
			// Place lobster directly on the GG jellyfish tile so contact triggers
			// damage on the next enemy tick.
			const j = g.state.activeEnemies.find((/** @type {any} */ e) => e.type === 'jellyfish');
			if (j) g.debug.placeLobster(j.tileX, j.tileY, 'right');
		});

		// Wait for the respawn dialogue to open. We give it a generous window
		// because patrol cadence is 3 ticks (~600ms at default tickMs).
		await page.waitForFunction(
			() => {
				const g = /** @type {any} */ (window).__game;
				return g.state.dialogue.active && g.state.dialogue.triggerKey === 'respawn';
			},
			null,
			{ timeout: 4000 },
		);

		// Critically: we are NOT yet at the spawn tile. Respawn is deferred.
		const mid = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return {
				roomId: g.state.currentRoomId,
				hearts: g.state.lobster.hearts,
				paused: g.state.paused,
				pending: g.state.pendingRespawn,
			};
		});
		expect(mid.roomId).toBe('GG');
		expect(mid.hearts).toBe(0);
		expect(mid.paused).toBe(true);
		expect(mid.pending).toBe(true);

		// Advance through the dialogue chunks until dismissal.
		for (let i = 0; i < 8; i++) {
			const stillActive = await page.evaluate(
				() => /** @type {any} */ (window).__game.state.dialogue.active,
			);
			if (!stillActive) break;
			await page.keyboard.press('Space');
		}

		// Now the respawn should have fired.
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.currentRoomId === 'SS',
		);
		const after = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return {
				roomId: g.state.currentRoomId,
				hearts: g.state.lobster.hearts,
				maxHearts: g.state.lobster.maxHearts,
				pending: g.state.pendingRespawn,
				dialogueActive: g.state.dialogue.active,
			};
		});
		expect(after.roomId).toBe('SS');
		expect(after.hearts).toBe(after.maxHearts);
		expect(after.pending).toBe(false);
		expect(after.dialogueActive).toBe(false);
	});
});
