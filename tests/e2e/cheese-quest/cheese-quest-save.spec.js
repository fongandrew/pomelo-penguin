import { expect, test } from '@playwright/test';

/**
 * Phase 11 — profiles & localStorage save.
 *
 * Boot-menu tests visit `/cheese-quest/` (no params) so they exercise the
 * Continue / New game flow. Reload-preserves-progress tests visit with
 * `?dialogue=off`, which auto-creates a profile and skips the menu so we can
 * drive the game directly via `window.__game`.
 */

const SAVE_KEY = 'cheeseQuest:v1';

test.describe('Phase 11 profiles & save', () => {
	// Playwright gives each test its own browser context, so localStorage
	// starts empty per test — no setup needed beyond what each test does.

	test('fresh browser shows boot menu with only "New game"; clicking it boots into level 1', async ({
		page,
	}) => {
		await page.goto('/cheese-quest/');
		await expect(page.getByTestId('boot-menu')).toBeVisible();
		// No saves yet → "Continue?" prompt + save list stay hidden.
		await expect(page.getByTestId('boot-continue-block')).toBeHidden();
		await expect(page.getByTestId('profile-play')).toHaveCount(0);

		await page.getByTestId('boot-new-game').click();
		await expect(page.getByTestId('boot-menu')).toBeHidden();
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const info = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return {
				name: g.profile.name,
				level: g.state.level.levelN,
				roomId: g.state.currentRoomId,
			};
		});
		expect(info.name).toBe('Save 1');
		expect(info.level).toBe(1);
		expect(info.roomId).toBe('SS');
	});

	test('returning player sees a save row with level + last-played meta', async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.collectedCheese.add('SS:3:3');
			g.state.onSave?.();
		});

		// Reload sans bypass — the boot menu lists the save.
		await page.goto('/cheese-quest/');
		await expect(page.getByTestId('boot-continue-block')).toBeVisible();
		const row = page.getByTestId('profile-play').first();
		const text = await row.textContent();
		expect(text).toContain('Save 1');
		expect(text).toContain('Level 1');
		expect(text).toContain('just now'); // relative-time formatter

		await row.click();
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const cheeseSize = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.collectedCheese.size,
		);
		expect(cheeseSize).toBe(1);
	});

	test('reload preserves collected cheese (auto-save fires on pickup)', async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const profileId = await page.evaluate(() => /** @type {any} */ (window).__game.profile.id);

		// SS spawn room cheese is at (3, 3). Walk onto it.
		await page.evaluate(() =>
			/** @type {any} */ (window).__game.debug.placeLobster(2, 3, 'right'),
		);
		await page.keyboard.press('ArrowRight');
		await page.waitForFunction(() => {
			const g = /** @type {any} */ (window).__game;
			return g.state.collectedCheese.size === 1;
		});

		const saved = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
		expect(saved).toBeTruthy();
		expect(
			saved && JSON.parse(saved).profiles[profileId].perLevel['1'].collectedCheese,
		).toEqual([{ roomId: 'SS', x: 3, y: 3 }]);

		await page.reload();
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const after = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return { cheeseSize: g.state.collectedCheese.size, profileId: g.profile.id };
		});
		expect(after.cheeseSize).toBe(1);
		expect(after.profileId).toBe(profileId);
	});

	test('reload places the lobster on the entry door, not on the arbitrary saved tile', async ({
		page,
	}) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.debug.placeLobster(5, 5, 'right');
			g.state.onSave?.();
		});

		await page.reload();
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const after = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return {
				roomId: g.state.currentRoomId,
				x: g.state.lobster.tileX,
				y: g.state.lobster.tileY,
			};
		});
		// (5, 5) isn't a door / not the spawn → falls through to spawn (1, 1).
		expect(after.roomId).toBe('SS');
		expect(after.x).toBe(1);
		expect(after.y).toBe(1);
	});

	test('reload after a room transition lands on the entry door', async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			const ssDoor = g.state.level.rooms.SS.doors.find((/** @type {any} */ d) => d.x === 9);
			g.debug.placeLobster(ssDoor.x, ssDoor.y, 'right');
		});
		await page.keyboard.press('ArrowRight');
		await page.waitForFunction(() => {
			const g = /** @type {any} */ (window).__game;
			return g.state.currentRoomId !== 'SS';
		});
		const beforeReload = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return {
				roomId: g.state.currentRoomId,
				x: g.state.lobster.tileX,
				y: g.state.lobster.tileY,
			};
		});

		await page.reload();
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const after = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return {
				roomId: g.state.currentRoomId,
				x: g.state.lobster.tileX,
				y: g.state.lobster.tileY,
			};
		});
		expect(after.roomId).toBe(beforeReload.roomId);
		expect(after.x).toBe(beforeReload.x);
		expect(after.y).toBe(beforeReload.y);
	});

	test('carrying a rock survives reload', async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.lobster.carryingRock = true;
			g.state.onSave?.();
		});
		await page.reload();
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const carrying = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.lobster.carryingRock,
		);
		expect(carrying).toBe(true);
	});

	test('defeated enemies persist across reload', async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.defeatedEnemies.add('SS:0');
			g.state.onSave?.();
		});
		await page.reload();
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const stillDefeated = await page.evaluate(() =>
			Array.from(/** @type {any} */ (window).__game.state.defeatedEnemies),
		);
		expect(stillDefeated).toContain('SS:0');
	});

	test('multi-save: New game adds another save without wiping the first', async ({ page }) => {
		// Save 1 — collect a cheese.
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.collectedCheese.add('SS:3:3');
			g.state.onSave?.();
		});

		// Open the boot menu (no params), click "New game" — adds Save 2.
		await page.goto('/cheese-quest/');
		await page.getByTestId('boot-new-game').click();
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		await page.evaluate(() => /** @type {any} */ (window).__game.state.onSave?.());

		const blob = await page.evaluate(() => {
			const raw = localStorage.getItem('cheeseQuest:v1');
			return raw ? JSON.parse(raw) : null;
		});
		expect(blob).toBeTruthy();
		const profiles = /** @type {any[]} */ (Object.values(blob.profiles));
		expect(profiles).toHaveLength(2);
		const names = profiles.map((p) => p.name).sort();
		expect(names).toEqual(['Save 1', 'Save 2']);
		const save1 = profiles.find((p) => p.name === 'Save 1');
		const save2 = profiles.find((p) => p.name === 'Save 2');
		expect(save1?.perLevel?.['1']?.collectedCheese).toEqual([{ roomId: 'SS', x: 3, y: 3 }]);
		expect(save2?.perLevel?.['1']?.collectedCheese ?? []).toEqual([]);
	});

	test('boot menu lists every save; clicking an older one loads it', async ({ page }) => {
		// Bootstrap Save 1.
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const firstId = await page.evaluate(() => /** @type {any} */ (window).__game.profile.id);
		await page.evaluate(() => /** @type {any} */ (window).__game.state.onSave?.());

		// Add Save 2 via the boot-menu New Game button.
		await page.goto('/cheese-quest/');
		await page.getByTestId('boot-new-game').click();
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		await page.evaluate(() => /** @type {any} */ (window).__game.state.onSave?.());

		// Boot menu now shows both saves directly — no "Load another save" hop.
		await page.goto('/cheese-quest/');
		await expect(page.getByTestId('profile-play')).toHaveCount(2);

		// Click Save 1's row.
		const save1Row = page.locator(`button.profile-play[data-profile-id="${firstId}"]`).first();
		await save1Row.click();

		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		const activeId = await page.evaluate(() => /** @type {any} */ (window).__game.profile.id);
		expect(activeId).toBe(firstId);
	});

	test('in-game ⚙ → Restart level clears per-level state but keeps cross-level flags', async ({
		page,
	}) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.state.collectedCheese.add('SS:3:3');
			g.state.flags.first_rock_seen = true;
			g.state.onSave?.();
		});

		// Click ⚙ → Restart level (auto-confirm window.confirm).
		page.on('dialog', (d) => d.accept());
		await page.getByTestId('hud-settings').click();
		await page.getByTestId('settings-restart').click();
		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.collectedCheese.size === 0,
		);
		const after = await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			return {
				cheeseSize: g.state.collectedCheese.size,
				rockFlag: g.state.flags.first_rock_seen,
				levelN: g.state.level.levelN,
			};
		});
		expect(after.cheeseSize).toBe(0);
		expect(after.rockFlag).toBe(true); // cross-level flag preserved
		expect(after.levelN).toBe(1);
	});

	test('in-game ⚙ → Switch levels gates on highestLevelReached', async ({ page }) => {
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);

		// Fresh profile → highestLevelReached = 1 → only level 1 unlocked.
		await page.getByTestId('hud-settings').click();
		await page.getByTestId('settings-switch-level').click();
		await expect(page.getByTestId('level-picker')).toBeVisible();
		await expect(page.getByTestId('level-pick-2')).toBeDisabled();
		await expect(page.getByTestId('level-pick-3')).toBeDisabled();
		await page.getByTestId('level-picker-cancel').click();
		await expect(page.getByTestId('level-picker')).toBeHidden();

		// Manually unlock level 2 (sim having advanced normally) and re-open picker.
		await page.evaluate(() => {
			const g = /** @type {any} */ (window).__game;
			g.profile.highestLevelReached = 2;
			g.state.onSave?.();
		});
		await page.getByTestId('hud-settings').click();
		await page.getByTestId('settings-switch-level').click();
		await expect(page.getByTestId('level-pick-2')).toBeEnabled();
		await expect(page.getByTestId('level-pick-3')).toBeDisabled();
		await page.getByTestId('level-pick-2').click();

		await page.waitForFunction(
			() => /** @type {any} */ (window).__game.state.level.levelN === 2,
		);
		const levelN = await page.evaluate(
			() => /** @type {any} */ (window).__game.state.level.levelN,
		);
		expect(levelN).toBe(2);
	});

	test('migration: pre-Phase-11 bare flag keys fold into a default profile', async ({ page }) => {
		await page.addInitScript(() => {
			localStorage.setItem('intro_seen', 'true');
			localStorage.setItem('first_rock_seen', 'true');
		});
		await page.goto('/cheese-quest/?dialogue=off');
		await page.waitForFunction(
			() => typeof (/** @type {any} */ (window).__game) !== 'undefined',
		);

		const result = await page.evaluate(() => {
			const introSeen = localStorage.getItem('intro_seen');
			const firstRock = localStorage.getItem('first_rock_seen');
			const blob = JSON.parse(localStorage.getItem('cheeseQuest:v1') ?? 'null');
			return { introSeen, firstRock, blob };
		});
		expect(result.introSeen).toBeNull();
		expect(result.firstRock).toBeNull();
		expect(result.blob).toBeTruthy();
		const profile = /** @type {any} */ (Object.values(result.blob.profiles)[0]);
		// Default name fallback is now "Save 1" (auto-generated for fresh profiles).
		expect(profile?.name).toBe('Save 1');
		expect(profile?.flags).toEqual({ intro_seen: true, first_rock_seen: true });
	});
});
