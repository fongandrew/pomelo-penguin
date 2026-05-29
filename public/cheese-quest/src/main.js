/**
 * Entry point — boots the engine, orchestrates level transitions.
 */

import { loadAssets } from './assets.js';
import { maybeDropHeart, onLobsterContact, respawn, tryAttack } from './combat.js';
import { parseDialogue, triggerDialogue } from './dialogue.js';
import { refreshActiveEnemies, tickEnemies, tickInk, updateEnemyVisuals } from './enemies.js';
import { createInputController, installGamepad, installKeyboard } from './input.js';
import { LevelParseError, loadLevelFromUrl } from './level.js';
import { startLoop } from './loop.js';
import { installMinimap } from './minimap.js';
import { consumeTapMove, tryStartHeldMove, updateSlide } from './movement.js';
import {
	installSettingsMenu,
	presentBootMenu,
	presentLevelPicker,
	presentSaveList,
} from './profile-ui.js';
import { resolveProjectileHits, tickProjectiles } from './projectiles.js';
import { draw, drawErrorPanel, setRenderOptions } from './render.js';
import {
	applyProfileToState,
	captureProfileFromState,
	createProfile,
	effectiveHighestLevel,
	loadAll,
	resetProfile,
	saveProfile,
	setLastUsed,
} from './save.js';
import { loadSettings, saveSettings } from './settings.js';
import { findUIElements, updateUI } from './ui.js';
import { applyLevel, createInitialState } from './world.js';

/** @typedef {import('./world.js').State} State */
/** @typedef {import('./world.js').Direction} Direction */
/** @typedef {import('./world.js').Level} Level */
/** @typedef {import('./save.js').Profile} Profile */
/** @typedef {import('./save.js').SaveBlob} SaveBlob */

const LEVEL_URLS = /** @type {const} */ ([
	'./levels/level1.txt',
	'./levels/level2.txt',
	'./levels/level3.txt',
]);

const DIALOGUE_URL = './levels/dialogue.txt';

const LEVEL_TRANSITION_MS = 1000;

const SKIP_BOOT_ONCE_KEY = 'cheeseQuest:skipBootOnce';

export async function start() {
	const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('game'));
	if (!canvas) {
		console.error('cheese-quest: #game canvas not found');
		return;
	}
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		console.error('cheese-quest: 2D context unavailable');
		return;
	}

	const params = new URLSearchParams(window.location.search);
	const dialogueOff = params.get('dialogue') === 'off';
	// One-shot bypass: in-game "Load game" / "New game" sets this so the
	// reload that follows boots straight into the chosen save instead of
	// double-prompting the boot menu. Cleared on read.
	const skipOnce = sessionStorage.getItem(SKIP_BOOT_ONCE_KEY) === '1';
	if (skipOnce) sessionStorage.removeItem(SKIP_BOOT_ONCE_KEY);
	const skipPicker = dialogueOff || params.get('picker') === 'skip' || skipOnce;

	// Log boot-resolved early so the boot smoke test (which doesn't dismiss the
	// picker) still sees the script URL resolved. Anything below this point may
	// block on user interaction.
	console.log('cheese quest booted');

	const settings = loadSettings();
	// Kick off asset preload in parallel with the boot menu — the picker
	// blocks on a click, so by the time the player chooses a save the images
	// have usually finished decoding.
	const assetsPromise = loadAssets();

	const { blob, profile } = await selectProfile(skipPicker);

	const assets = await assetsPromise;
	setRenderOptions({ assets, useEmoji: settings.useEmoji });

	const initialLevelN = levelNForProfile(profile);
	let level;
	try {
		level = await loadLevelFromUrl(
			LEVEL_URLS[initialLevelN - 1] ?? LEVEL_URLS[0],
			initialLevelN,
		);
	} catch (e) {
		const err = {
			message: e instanceof Error ? e.message : String(e),
			roomId: e instanceof LevelParseError ? e.roomId : null,
		};
		console.error('cheese-quest: level load failed:', err);
		drawErrorPanel(ctx, err, canvas.width, canvas.height);
		const win = /** @type {Window & { __game?: object }} */ (window);
		win.__game = { error: err };
		console.log('cheese quest booted (with error)');
		return;
	}

	const state = createInitialState(level);
	applyProfileToState(state, profile);
	if (profile.currentLevel === 'completed') state.gameComplete = true;
	refreshActiveEnemies(state);

	// Dialogue is best-effort: if dialogue.txt 404s or fails to parse, the
	// game still runs (just without overlay text).
	try {
		const dialogueText = await (await fetch(DIALOGUE_URL)).text();
		state.dialogueDb = parseDialogue(dialogueText);
	} catch (e) {
		console.warn('cheese-quest: dialogue load failed:', e);
	}

	const input = createInputController(state);
	const teardownKeyboard = installKeyboard(input);
	const teardownGamepad = installGamepad(input);
	const ui = findUIElements();

	state.onFlagReached = () => {
		void onFlagReached(state);
	};
	state.onSave = () => {
		captureProfileFromState(profile, state);
		saveProfile(blob, profile);
	};
	state.onRespawn = () => {
		respawn(state);
	};

	const teardownSettings = installSettingsMenu(() => profile, {
		onLoadGame: () => {
			void handleLoadGame(state, blob, profile.id);
		},
		onNewGame: () => {
			state.onSave?.();
			const fresh = createProfile(blob);
			setLastUsed(blob, fresh.id);
			sessionStorage.setItem(SKIP_BOOT_ONCE_KEY, '1');
			window.location.reload();
		},
		onRestartLevel: () => {
			void handleRestartLevel(state);
		},
		onSwitchLevel: () => {
			void handleSwitchLevel(state, profile);
		},
		getUseEmoji: () => settings.useEmoji,
		onToggleUseEmoji: (next) => {
			settings.useEmoji = next;
			saveSettings(settings);
			setRenderOptions({ assets, useEmoji: next });
		},
	});

	const teardownMinimap = installMinimap(() => state);

	const teardownPlayAgain = installPlayAgainButton(() => {
		resetProfile(blob, profile.id);
		sessionStorage.setItem(SKIP_BOOT_ONCE_KEY, '1');
		window.location.reload();
	});

	const enemyHooks = { onLobsterContact };
	/** @type {(s: State, tile: { x: number, y: number }) => void} */
	const onProjectileKill = (s, tile) => maybeDropHeart(s, tile.x, tile.y);

	/** @param {State} s @param {number} now */
	const tick = (s, now) => {
		s.tickCount += 1;
		if (s.levelComplete || s.gameComplete) return;
		tryStartHeldMove(s, input, now);
		// Order matters: tickProjectiles MUST run before tickEnemies. Otherwise a
		// projectile heading directly toward an enemy along the enemy's line of
		// motion can swap positions with it on a cadence boundary and never
		// register the hit. Concretely: if the projectile would arrive at the
		// enemy's current tile this tick AND the enemy moves AWAY from that tile
		// the same tick, then with enemies-first the projectile checks the now-
		// vacated tile, sees no enemy, and sails past — the rock and the shark
		// "clip" through each other. Resolving the projectile first locks in the
		// hit against the enemy's pre-move tile. (The drawFrame call to
		// tickProjectiles is still needed for sub-tick visual sync; calling it
		// twice is idempotent — tilesChecked only advances forward.)
		//
		// The post-pass `resolveProjectileHits` covers the converse case: the
		// enemy walks ONTO a projectile's current tile after tickProjectiles
		// already cleared that tile this tick. Without it the next tick's
		// projectile pass advances past (tilesChecked already counted that
		// tile), and the rock again sails through the shark.
		tickProjectiles(s, now, onProjectileKill);
		tickEnemies(s, now, enemyHooks);
		resolveProjectileHits(s, now, onProjectileKill);
		tickInk(s, now);
	};

	/** @param {State} s @param {number} now */
	const drawFrame = (s, now) => {
		// Skip simulation while paused (dialogue active) so the frame just
		// re-renders the frozen world plus the overlay on top.
		if (!s.levelComplete && !s.gameComplete && !s.paused) {
			tryAttack(s, input, now);
			consumeTapMove(s, input, now);
			updateSlide(s, input, now);
			updateEnemyVisuals(s, now);
			tickProjectiles(s, now, onProjectileKill);
		}
		draw(ctx, s, now);
		updateUI(ui, s);
	};

	const stop = startLoop({ state, tick, draw: drawFrame });

	// Persist the initial post-load state once — covers the case where the
	// player exits before any further save trigger fires.
	state.onSave?.();

	exposeDebug(state, input, profile, blob, assets, settings, () => {
		teardownKeyboard();
		teardownGamepad();
		teardownSettings();
		teardownMinimap();
		teardownPlayAgain();
		stop();
	});

	if (dialogueOff) {
		state.flags.intro_seen = true;
		state.flags.first_rock_seen = true;
		state.dialogueDb = new Map();
	} else if (!state.flags.intro_seen && !state.gameComplete) {
		triggerDialogue(state, 'intro', performance.now());
	}
}

/**
 * Pick a profile to play as. Real users always see the picker; tests
 * (`?dialogue=off`) auto-pick the last-used profile (or auto-create one) so
 * pre-Phase-11 specs keep booting without a click.
 *
 * @param {boolean} bypassPicker
 * @returns {Promise<{ blob: SaveBlob, profile: Profile }>}
 */
async function selectProfile(bypassPicker) {
	if (bypassPicker) {
		const blob = loadAll();
		const lastId = blob.lastUsedProfileId;
		const existing = lastId ? blob.profiles[lastId] : null;
		if (existing) return { blob, profile: existing };
		const profile = createProfile(blob);
		return { blob, profile };
	}
	return presentBootMenu();
}

/**
 * Open the save list, switch profiles if the player picked a different one.
 * Switching reloads the page so we boot cleanly into the chosen save's
 * level + state.
 *
 * @param {State} state
 * @param {SaveBlob} blob
 * @param {string} currentId
 */
async function handleLoadGame(state, blob, currentId) {
	state.onSave?.();
	const chosen = await presentSaveList(blob);
	if (!chosen || chosen.id === currentId) return;
	setLastUsed(blob, chosen.id);
	sessionStorage.setItem(SKIP_BOOT_ONCE_KEY, '1');
	window.location.reload();
}

/**
 * Restart the current level: re-fetch + applyLevel, refresh enemies, save.
 * Per-level state (cheese, defeated enemies, rocks, hearts pool refill) is
 * cleared by applyLevel. Cross-level flags (intro_seen, etc.) are kept.
 *
 * @param {State} state
 */
async function handleRestartLevel(state) {
	const n = state.level.levelN;
	const url = LEVEL_URLS[n - 1];
	if (!url) return;
	try {
		const reloaded = await loadLevelFromUrl(url, n);
		applyLevel(state, reloaded);
		refreshActiveEnemies(state);
		state.onSave?.();
	} catch (e) {
		console.error('cheese-quest: restart level failed:', e);
	}
}

/**
 * Open the level picker; on selection, load that level fresh. The picker
 * caps at the player's highest unlocked level so kids can only revisit
 * levels they've already played through normally.
 *
 * @param {State} state
 * @param {Profile} profile
 */
async function handleSwitchLevel(state, profile) {
	const n = await presentLevelPicker(effectiveHighestLevel(profile));
	if (!n) return;
	const url = LEVEL_URLS[n - 1];
	if (!url) return;
	try {
		const next = await loadLevelFromUrl(url, n);
		applyLevel(state, next);
		refreshActiveEnemies(state);
		state.gameComplete = false;
		state.levelComplete = false;
		state.onSave?.();
	} catch (e) {
		console.error('cheese-quest: switch level failed:', e);
	}
}

/**
 * Wire the "Play again" button on the game-complete overlay. Click resets
 * the current profile in place (same name, fresh progress) and reloads with
 * the boot-menu skip flag so the game lands straight back at level 1.
 *
 * @param {() => void} onClick
 * @returns {() => void} teardown
 */
function installPlayAgainButton(onClick) {
	const button = /** @type {HTMLButtonElement | null} */ (document.getElementById('play-again'));
	if (!button) return () => {};
	button.addEventListener('click', onClick);
	return () => button.removeEventListener('click', onClick);
}

/**
 * @param {Profile} profile
 * @returns {1 | 2 | 3}
 */
function levelNForProfile(profile) {
	const lvl = profile.currentLevel;
	if (lvl === 1 || lvl === 2 || lvl === 3) return lvl;
	return 1; // 'completed' or invalid → boot into level 1
}

/**
 * Trigger a dialogue and return a promise that resolves when the player
 * dismisses it. Resolves immediately if the trigger didn't open the overlay
 * (e.g. flag already set, or no entry in dialogueDb).
 *
 * @param {State} state
 * @param {string} key
 */
function showDialogueAndWait(state, key) {
	const opened = triggerDialogue(state, key, performance.now());
	if (!opened) return Promise.resolve();
	return /** @type {Promise<void>} */ (
		new Promise((resolve) => {
			const check = () => {
				if (!state.dialogue.active) resolve();
				else setTimeout(check, 50);
			};
			check();
		})
	);
}

/**
 * Level-complete sequence. Sets the flag, waits a beat, advances. After
 * level 3, sets gameComplete instead. Errors fall through to the error
 * panel.
 *
 * @param {State} state
 */
async function onFlagReached(state) {
	const lobster = state.lobster;
	lobster.sliding = false;
	const beatN = state.level.levelN;

	// Show the level-complete dialogue FIRST. The HTML "Loading next level…"
	// overlay (z-index 10) would otherwise sit on top of the canvas-rendered
	// dialogue and hide it, so we hold off on flipping `levelComplete` until
	// the player has dismissed.
	await showDialogueAndWait(state, `level${beatN}_complete`);

	state.levelComplete = true;
	await sleep(LEVEL_TRANSITION_MS);

	const nextN = beatN + 1;
	if (beatN >= 3 || nextN > LEVEL_URLS.length) {
		state.gameComplete = true;
		state.levelComplete = false;
		state.onSave?.();
		return;
	}

	const url = LEVEL_URLS[nextN - 1];
	if (!url) {
		state.gameComplete = true;
		state.levelComplete = false;
		return;
	}
	try {
		const next = await loadLevelFromUrl(url, nextN);
		applyLevel(state, next);
		refreshActiveEnemies(state);
		state.onSave?.();
	} catch (e) {
		state.error = {
			message: e instanceof Error ? e.message : String(e),
			roomId: e instanceof LevelParseError ? e.roomId : null,
		};
	}
	state.levelComplete = false;
	await showDialogueAndWait(state, `level${nextN}_start`);
}

/** @param {number} ms */
function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * @param {State} state
 * @param {import('./input.js').InputController} input
 * @param {Profile} profile
 * @param {SaveBlob} blob
 * @param {import('./assets.js').AssetRegistry} assets
 * @param {import('./settings.js').Settings} settings
 * @param {() => void} stop
 */
function exposeDebug(state, input, profile, blob, assets, settings, stop) {
	const win = /** @type {Window & { __game?: object }} */ (window);
	win.__game = {
		state,
		profile,
		saveBlob: blob,
		assets,
		settings,
		tickCount: () => state.tickCount,
		pause: () => {
			state.paused = true;
		},
		resume: () => {
			state.paused = false;
		},
		stop,
		debug: {
			input,
			/**
			 * @param {number} x
			 * @param {number} y
			 * @param {Direction} [facing]
			 */
			placeLobster(x, y, facing) {
				const l = state.lobster;
				l.tileX = x;
				l.tileY = y;
				l.visualX = x;
				l.visualY = y;
				l.slideFromX = x;
				l.slideFromY = y;
				l.sliding = false;
				l.continuous = false;
				l.justTransitioned = false;
				if (facing) l.facing = facing;
			},
			/** Mark every cheese in the level collected (for tests). */
			collectAllCheese() {
				for (const room of Object.values(state.level.rooms)) {
					for (const c of room.cheeseTiles) {
						state.collectedCheese.add(`${room.id}:${c.x}:${c.y}`);
					}
				}
			},
			/**
			 * Force-load a level by number (1, 2, or 3). Async — returns the promise.
			 *
			 * @param {number} n
			 */
			async loadLevel(n) {
				const url = LEVEL_URLS[n - 1];
				if (!url) throw new Error(`No level ${n}`);
				const lvl = await loadLevelFromUrl(url, n);
				applyLevel(state, lvl);
				refreshActiveEnemies(state);
			},
			/**
			 * Load the shooting-gallery sandbox level — single 10×10 room with
			 * rocks scattered for ammo, a same-row shark for swap-pass-through
			 * practice, and assorted enemies in horizontal lanes. Use levelN=99
			 * so it doesn't slot into the regular 1→2→3 progression; touching
			 * the finish flag will trigger the game-complete overlay (ignore or
			 * reload to reset).
			 */
			async loadGallery() {
				const lvl = await loadLevelFromUrl('./levels/debug-gallery.txt', 99);
				applyLevel(state, lvl);
				refreshActiveEnemies(state);
			},
			/** Refresh active enemies for the current room (e.g. after a debug placement). */
			refreshEnemies() {
				refreshActiveEnemies(state);
			},
			/** Set state.rng to return a constant; pass null to restore Math.random. */
			stubRng(/** @type {number | null} */ value) {
				state.rng = value === null ? Math.random : () => value;
			},
			/** @param {number} n */
			setHearts(n) {
				state.lobster.hearts = n;
			},
		},
	};
}
