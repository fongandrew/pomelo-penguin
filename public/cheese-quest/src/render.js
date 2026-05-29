/**
 * Render module — pure for the state passed in. Theme registry chooses the
 * wall/background renderers; per-tile overlays (doors, cheese, finish,
 * enemies) draw on top of the base tiles.
 */

import { emptyAssetRegistry } from './assets.js';
import { projectileVisualTile } from './projectiles.js';
import {
	cheeseKey,
	cheeseRemainingInLevel,
	doorAt,
	isWallAt,
	rockKey,
	TILE,
	TILE_SIZE,
} from './world.js';

/** @typedef {import('./world.js').State} State */
/** @typedef {import('./world.js').Theme} Theme */
/** @typedef {import('./world.js').ParsedRoom} ParsedRoom */
/** @typedef {import('./world.js').Lobster} Lobster */
/** @typedef {import('./world.js').Enemy} Enemy */
/** @typedef {import('./world.js').Direction} Direction */
/** @typedef {import('./world.js').LevelLoadError} LevelLoadError */
/** @typedef {import('./assets.js').AssetRegistry} AssetRegistry */

/**
 * @typedef {object} RenderOptions
 * @property {AssetRegistry} assets
 * @property {boolean} useEmoji  When true, the renderer ignores sprites and draws emoji.
 */

/**
 * Module-level render options. Set by `setRenderOptions` (called from main.js
 * once assets and settings are loaded). Defaults to emoji-only with no sprites
 * so unit tests and any pre-boot draw call still work.
 *
 * @type {RenderOptions}
 */
let renderOptions = { assets: emptyAssetRegistry(), useEmoji: true };

/** @param {RenderOptions} opts */
export function setRenderOptions(opts) {
	renderOptions = opts;
}

/** Walking animation: alternate frames every WALK_FRAME_MS while sliding. */
const WALK_FRAME_MS = 100;

/** Sprites are drawn slightly larger than the tile so they fill the cell. */
const SPRITE_DRAW_SIZE = TILE_SIZE;

/**
 * Convert a tile coordinate to the pixel coordinate of the tile's center.
 *
 * @param {number} tile
 * @returns {number}
 */
export function tileToPixelCenter(tile) {
	return (tile + 0.5) * TILE_SIZE;
}

/**
 * @typedef {object} ThemeRenderers
 * @property {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} background
 * @property {(ctx: CanvasRenderingContext2D, x: number, y: number) => void} wall
 */

/** @type {Record<Theme, ThemeRenderers>} */
const THEMES = {
	seaweed: {
		background: drawSandChecker,
		wall: (ctx, x, y) => drawEmojiAt(ctx, '🌿', x, y),
	},
	// Phase 7 will swap the shipwreck wall sprite; for now use a placeholder.
	shipwreck: {
		background: (ctx, w, h) => fillBg(ctx, w, h, '#5b432e'),
		wall: (ctx, x, y) => drawEmojiAt(ctx, '🪵', x, y),
	},
	// Phase 8 will swap the coral wall sprite.
	coral: {
		background: (ctx, w, h) => fillBg(ctx, w, h, '#1a4d6b'),
		wall: (ctx, x, y) => drawEmojiAt(ctx, '🪸', x, y),
	},
};

/** @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h */
function drawSandChecker(ctx, w, h) {
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const even = (x + y) % 2 === 0;
			ctx.fillStyle = even ? '#f4e4bc' : '#ecd9a8';
			ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
		}
	}
}

/** @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h @param {string} color */
function fillBg(ctx, w, h, color) {
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, w * TILE_SIZE, h * TILE_SIZE);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} emoji
 * @param {number} tileX  May be fractional during a slide.
 * @param {number} tileY
 */
function drawEmojiAt(ctx, emoji, tileX, tileY) {
	ctx.font = `${TILE_SIZE * 0.8}px serif`;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillText(emoji, tileToPixelCenter(tileX), tileToPixelCenter(tileY));
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {ParsedRoom} room
 * @param {Theme} theme
 */
function drawWalls(ctx, room, theme) {
	const wall = THEMES[theme].wall;
	for (let y = 0; y < room.h; y++) {
		for (let x = 0; x < room.w; x++) {
			if (room.tiles[y]?.[x] === TILE.WALL) wall(ctx, x, y);
		}
	}
}

/** @param {CanvasRenderingContext2D} ctx @param {ParsedRoom} room */
function drawDoors(ctx, room) {
	for (const door of room.doors) {
		drawEmojiAt(ctx, '🚪', door.x, door.y);
	}
}

/** @param {import('./world.js').PatrolType} type */
function enemyEmoji(type) {
	switch (type) {
		case 'jellyfish':
			return '🪼';
		case 'shark':
			return '🦈';
		case 'octopus':
			return '🐙';
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} now
 */
function drawOverlays(ctx, state, now) {
	const room = state.currentRoom;
	for (const c of room.cheeseTiles) {
		if (state.collectedCheese.has(cheeseKey(state.currentRoomId, c.x, c.y))) continue;
		drawEmojiAt(ctx, '🧀', c.x, c.y);
	}
	for (const r of room.rockTiles) {
		// Skip rocks that have been picked up.
		if (state.consumedRocks.has(rockKey(state.currentRoomId, r.x, r.y))) continue;
		drawEmojiAt(ctx, '🪨', r.x, r.y);
	}

	// Heart drops — only those in the current room. Stored as a flat Set keyed
	// `roomId:x:y`; iterate and decode.
	const prefix = `${state.currentRoomId}:`;
	for (const key of state.heartDrops) {
		if (!key.startsWith(prefix)) continue;
		const [, xs, ys] = key.split(':');
		drawEmojiAt(ctx, '❤️', Number(xs), Number(ys));
	}

	// Projectiles (rocks in flight).
	for (const p of state.projectiles) {
		const pos = projectileVisualTile(p, now);
		drawEmojiAt(ctx, '🪨', pos.x, pos.y);
	}

	if (room.finish) drawFinishFlag(ctx, state, room.finish.x, room.finish.y, now);

	// Live enemies (skips defeated ones — they're not in activeEnemies).
	for (const enemy of state.activeEnemies) {
		if (enemy.type === 'shark') {
			drawShark(
				ctx,
				enemy.visualX,
				enemy.visualY,
				sharkFacing(enemy),
				now,
				sharkSeesLobster(state, enemy),
			);
		} else {
			drawEmojiAt(ctx, enemyEmoji(enemy.type), enemy.visualX, enemy.visualY);
		}
	}
}

/** Chomp cycle when the shark has the lobster in its sights: gape → snap → closed. */
const SHARK_CHOMP_FRAMES = [2, 3, 1];

/** Per-frame duration of the chomp cycle, ms. */
const SHARK_CHOMP_FRAME_MS = 120;

/**
 * Sharks draw at 2× tile size while still occupying one logical tile — see
 * `drawShark` for how the oversized sprite is anchored over its tile.
 */
const SHARK_DRAW_SIZE = TILE_SIZE * 2;

/**
 * Shark facing from its patrol direction. The art faces left, so that's the
 * sensible default when the shark is momentarily boxed in (no direction).
 *
 * @param {Enemy} enemy
 * @returns {Direction}
 */
export function sharkFacing(enemy) {
	if (enemy.dirDx < 0) return 'left';
	if (enemy.dirDx > 0) return 'right';
	if (enemy.dirDy < 0) return 'up';
	if (enemy.dirDy > 0) return 'down';
	return 'left';
}

/**
 * True when the lobster sits on a clear straight line directly ahead of the
 * shark along its facing direction — no walls or doors between them. Drives the
 * chomp animation. Tile-based (not visual) so it stays deterministic/testable.
 *
 * @param {State} state
 * @param {Enemy} enemy
 * @returns {boolean}
 */
export function sharkSeesLobster(state, enemy) {
	const { dirDx, dirDy } = enemy;
	if (dirDx === 0 && dirDy === 0) return false;
	const room = state.currentRoom;
	const lob = state.lobster;
	let x = enemy.tileX + dirDx;
	let y = enemy.tileY + dirDy;
	while (!isWallAt(state, x, y) && !doorAt(room, x, y)) {
		if (x === lob.tileX && y === lob.tileY) return true;
		x += dirDx;
		y += dirDy;
	}
	return false;
}

/**
 * Pick a shark sprite frame (1, 2, or 3). Returns null in emoji mode or before
 * art loads; falls back to frame 1 if a specific chomp frame is missing.
 *
 * @param {number} frame
 * @returns {HTMLImageElement | null}
 */
function sharkSprite(frame) {
	if (renderOptions.useEmoji) return null;
	return (
		renderOptions.assets.get(`sharky-${frame}`) ?? renderOptions.assets.get('sharky-1') ?? null
	);
}

/**
 * Draw a shark at a (possibly fractional) tile position, oriented to `facing`
 * (art's default pose faces left), cycling the chomp animation while `chomping`.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} visualX
 * @param {number} visualY
 * @param {Direction} facing
 * @param {number} now
 * @param {boolean} chomping
 */
function drawShark(ctx, visualX, visualY, facing, now, chomping) {
	const frame = chomping
		? (SHARK_CHOMP_FRAMES[Math.floor(now / SHARK_CHOMP_FRAME_MS) % SHARK_CHOMP_FRAMES.length] ??
			1)
		: 1;
	const sprite = sharkSprite(frame);
	if (!sprite) {
		drawEmojiAt(ctx, '🦈', visualX, visualY);
		return;
	}
	ctx.save();
	ctx.translate(tileToPixelCenter(visualX), tileToPixelCenter(visualY));
	// Re-aim the left-facing art: flip for right, quarter-turn for up/down.
	if (facing === 'right') ctx.scale(-1, 1);
	else if (facing === 'up') ctx.rotate(Math.PI / 2);
	else if (facing === 'down') ctx.rotate(-Math.PI / 2);
	// 2× sprite, but only one tile is the real footprint. In the left-facing
	// local frame the head fills the occupied tile (local x ∈ [-TILE/2, +TILE/2])
	// while the back half (tail) trails out to +1.5·TILE — i.e. behind the
	// facing direction. The extra height splits 50/50 above and below the tile.
	// The facing transform above rotates this whole layout into place.
	ctx.drawImage(sprite, -TILE_SIZE / 2, -SHARK_DRAW_SIZE / 2, SHARK_DRAW_SIZE, SHARK_DRAW_SIZE);
	ctx.restore();
}

/**
 * Flag bob: low-amplitude / slow when cheese is incomplete; faster + bigger
 * once all cheese has been collected. Reads from state so the test can verify
 * the regime via assertion on `cheeseRemainingInLevel(state)`.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} tileX
 * @param {number} tileY
 * @param {number} now
 */
function drawFinishFlag(ctx, state, tileX, tileY, now) {
	const complete = cheeseRemainingInLevel(state) === 0;
	const amp = complete ? 6 : 2;
	const speed = complete ? 0.008 : 0.003;
	const yOffset = Math.sin(now * speed) * amp;
	const scale = complete ? 1.05 + Math.sin(now * 0.005) * 0.05 : 1;

	ctx.save();
	ctx.translate(tileToPixelCenter(tileX), tileToPixelCenter(tileY) + yOffset);
	if (scale !== 1) ctx.scale(scale, scale);
	ctx.font = `${TILE_SIZE * 0.8}px serif`;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillText('🏁', 0, 0);
	ctx.restore();
}

/**
 * @param {Lobster['facing']} facing
 * @returns {number}
 */
function lobsterRotation(facing) {
	switch (facing) {
		case 'up':
			return 0;
		case 'right':
			return Math.PI / 2;
		case 'down':
			return Math.PI;
		case 'left':
			return -Math.PI / 2;
	}
}

/** @param {CanvasRenderingContext2D} ctx @param {State} state @param {number} now */
function drawLobster(ctx, state, now) {
	const { visualX, visualY, facing, sliding, attackBurstUntil, invulnUntil } = state.lobster;

	// Lunge: small forward shift toward the target tile that peaks mid-attack
	// and returns to 0 by the end of the burst window.
	let lungeX = 0;
	let lungeY = 0;
	if (now < attackBurstUntil) {
		const t = 1 - (attackBurstUntil - now) / 200; // 0..1 over ATTACK_BURST_MS
		const lunge = Math.sin(t * Math.PI) * 0.2;
		const v = facing === 'right' ? 1 : facing === 'left' ? -1 : 0;
		const u = facing === 'down' ? 1 : facing === 'up' ? -1 : 0;
		lungeX = v * lunge;
		lungeY = u * lunge;
	}

	// Invuln flash: alternating opacity at ~5Hz.
	const flashing = now < invulnUntil && Math.floor(now / 100) % 2 === 0;

	// Walking-frame index: alternate while sliding, freeze on frame 0 idle.
	const frameIdx = sliding ? Math.floor(now / WALK_FRAME_MS) % 2 : 0;
	const sprite = lobsterSprite(frameIdx);

	ctx.save();
	if (flashing) ctx.globalAlpha = 0.4;
	ctx.translate(tileToPixelCenter(visualX + lungeX), tileToPixelCenter(visualY + lungeY));
	ctx.rotate(lobsterRotation(facing));
	if (sprite) {
		ctx.drawImage(
			sprite,
			-SPRITE_DRAW_SIZE / 2,
			-SPRITE_DRAW_SIZE / 2,
			SPRITE_DRAW_SIZE,
			SPRITE_DRAW_SIZE,
		);
	} else {
		ctx.font = `${TILE_SIZE * 0.8}px serif`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText('🦞', 0, 0);
	}
	ctx.restore();
}

/**
 * Pick the lobster sprite for `frameIdx` (0 or 1). Returns null when emoji
 * mode is on or the asset hasn't loaded — the caller falls back to emoji.
 *
 * @param {number} frameIdx
 * @returns {HTMLImageElement | null}
 */
function lobsterSprite(frameIdx) {
	if (renderOptions.useEmoji) return null;
	const name = frameIdx === 0 ? 'lobster-1' : 'lobster-2';
	const img = renderOptions.assets.get(name);
	if (img) return img;
	// Fall back to whichever frame did load — better one-pose animation than
	// a sudden emoji pop if only one of the two is available.
	return renderOptions.assets.get('lobster-1') ?? renderOptions.assets.get('lobster-2') ?? null;
}

/**
 * Pinch / 💥 burst on the target tile in front of the lobster. Drawn AFTER
 * ink (and after dying enemies) so it always reads through obscuring effects
 * — players need an unambiguous "yes, the attack landed" signal even inside
 * an ink cloud.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} now
 */
function drawAttackBurst(ctx, state, now) {
	const { facing, attackBurstUntil } = state.lobster;
	if (now >= attackBurstUntil) return;
	const v = facing === 'right' ? 1 : facing === 'left' ? -1 : 0;
	const u = facing === 'down' ? 1 : facing === 'up' ? -1 : 0;
	const tx = state.lobster.tileX + v;
	const ty = state.lobster.tileY + u;
	const t = 1 - (attackBurstUntil - now) / 200;
	const scale = 0.6 + t * 0.8;
	const alpha = 1 - t;
	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.translate(tileToPixelCenter(tx), tileToPixelCenter(ty));
	ctx.scale(scale, scale);
	ctx.font = `${TILE_SIZE * 0.8}px serif`;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillText('💥', 0, 0);
	ctx.restore();
}

/**
 * Mario-style death animation: enemy bounces straight up for the first
 * ~40% of the window, then falls straight down past the bottom of the room
 * (rotating slightly) and fades in the final stretch. Drawn AFTER ink so the
 * kill is visible to the player even mid-ink-cloud.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} now
 */
function drawDyingEnemies(ctx, state, now) {
	if (state.dyingEnemies.length === 0) return;
	const dur = state.dyingDurationMs;
	const room = state.currentRoom;
	for (const d of state.dyingEnemies) {
		const t = (now - d.killedAt) / dur;
		if (t < 0 || t >= 1) continue;
		let yOff;
		let rot;
		let alpha = 1;
		if (t < 0.4) {
			// Bounce up: peaks ~1 tile above the death tile.
			const u = t / 0.4;
			yOff = -Math.sin(u * Math.PI);
			rot = u * 0.4;
		} else {
			// Fall off the bottom of the room. Rotates and fades.
			const u = (t - 0.4) / 0.6;
			yOff = u * (room.h - d.tileY + 1.5);
			rot = 0.4 + u * 1.2;
			alpha = 1 - Math.max(0, (t - 0.6) / 0.4);
		}
		ctx.save();
		ctx.globalAlpha = alpha;
		ctx.translate(tileToPixelCenter(d.tileX), tileToPixelCenter(d.tileY + yOff));
		ctx.rotate(rot);
		const sprite = d.type === 'shark' ? sharkSprite(1) : null;
		if (sprite) {
			// Centered (not tile-anchored) — it's tumbling off, no longer a footprint.
			ctx.drawImage(
				sprite,
				-SHARK_DRAW_SIZE / 2,
				-SHARK_DRAW_SIZE / 2,
				SHARK_DRAW_SIZE,
				SHARK_DRAW_SIZE,
			);
		} else {
			ctx.font = `${TILE_SIZE * 0.8}px serif`;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillText(enemyEmoji(d.type), 0, 0);
		}
		ctx.restore();
	}
}

/**
 * Brief red overlay on damage. Fades out over ~200ms. Drawn after ink + bursts
 * so it tints everything except the dialogue panel.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} now
 * @param {number} canvasW
 * @param {number} canvasH
 */
function drawHitFlash(ctx, state, now, canvasW, canvasH) {
	const FLASH_MS = 220;
	const since = now - state.lobster.lastHitAt;
	if (since < 0 || since >= FLASH_MS) return;
	const alpha = 0.55 * (1 - since / FLASH_MS);
	ctx.save();
	ctx.fillStyle = `rgba(220, 30, 30, ${alpha})`;
	ctx.fillRect(0, 0, canvasW, canvasH);
	ctx.restore();
}

/**
 * Opaque ink blots covering the inked tiles. Drawn LAST so they cover the
 * lobster and any enemies/projectiles on those tiles — that's the design
 * (master spec § Ink: "completely hide ... and anything else underneath").
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} now
 */
function drawInk(ctx, state, now) {
	if (state.inkTiles.size === 0) return;
	const prefix = `${state.currentRoomId}:`;
	ctx.save();
	ctx.fillStyle = '#0a0a1f';
	for (const [key, expiresAt] of state.inkTiles) {
		if (expiresAt <= now) continue;
		if (!key.startsWith(prefix)) continue;
		const parts = key.split(':');
		const x = Number(parts[1]);
		const y = Number(parts[2]);
		ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
	}
	ctx.restore();
}

/**
 * Talking-head dialogue overlay. Drawn last (after ink) so it covers
 * everything when active.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} canvasW
 * @param {number} canvasH
 */
function drawDialogue(ctx, state, canvasW, canvasH) {
	const d = state.dialogue;
	if (!d.active) return;
	const chunk = d.lines[d.chunkIndex] ?? '';

	// Panel: bottom 40% of canvas, slight inset.
	const panelH = Math.floor(canvasH * 0.4);
	const panelY = canvasH - panelH - 16;
	const panelX = 16;
	const panelW = canvasW - 32;

	ctx.save();
	ctx.fillStyle = 'rgba(10, 26, 42, 0.94)';
	ctx.strokeStyle = '#ffd166';
	ctx.lineWidth = 3;
	ctx.fillRect(panelX, panelY, panelW, panelH);
	ctx.strokeRect(panelX, panelY, panelW, panelH);

	// Portrait on the left, text on the right.
	const portraitSize = panelH - 32;
	if (d.portrait) {
		ctx.font = `${portraitSize}px serif`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillStyle = '#fff';
		ctx.fillText(d.portrait, panelX + 16 + portraitSize / 2, panelY + 16 + portraitSize / 2);
	}

	const textX = panelX + 32 + portraitSize;
	const textW = panelW - (textX - panelX) - 16;

	// Speaker name (smaller, accent color).
	ctx.fillStyle = '#ffd166';
	ctx.font = '18px system-ui, sans-serif';
	ctx.textAlign = 'left';
	ctx.textBaseline = 'top';
	if (d.name) ctx.fillText(d.name.toUpperCase(), textX, panelY + 18);

	// Text body.
	ctx.fillStyle = '#fff';
	ctx.font = '20px system-ui, sans-serif';
	wrapText(ctx, chunk, textX, panelY + 50, textW, 26);

	// "tap to advance" hint.
	ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
	ctx.font = '14px system-ui, sans-serif';
	ctx.textAlign = 'right';
	ctx.fillText('tap to continue · space / enter', panelX + panelW - 16, panelY + panelH - 22);

	ctx.restore();
}

/**
 * Draw a complete frame. Layer order:
 *   background → walls → doors → overlays → lobster → ink
 *   → dying-enemy animation → attack burst → hit flash → dialogue
 * The last four layers all sit ON TOP of ink so the player gets unambiguous
 * combat feedback even when an octopus has obscured the field.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {State} state
 * @param {number} now
 */
export function draw(ctx, state, now) {
	const room = state.currentRoom;
	const theme = state.level.theme;
	const canvasW = room.w * TILE_SIZE;
	const canvasH = room.h * TILE_SIZE;
	THEMES[theme].background(ctx, room.w, room.h);
	drawWalls(ctx, room, theme);
	drawDoors(ctx, room);
	drawOverlays(ctx, state, now);
	drawLobster(ctx, state, now);
	drawInk(ctx, state, now);
	drawDyingEnemies(ctx, state, now);
	drawAttackBurst(ctx, state, now);
	drawHitFlash(ctx, state, now, canvasW, canvasH);
	drawDialogue(ctx, state, canvasW, canvasH);
}

/**
 * Render a level-load error as a red panel covering the canvas. Used by the
 * boot path when `parseLevel` throws.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {LevelLoadError} err
 * @param {number} w  canvas width
 * @param {number} h  canvas height
 */
export function drawErrorPanel(ctx, err, w, h) {
	ctx.fillStyle = '#3a0a0a';
	ctx.fillRect(0, 0, w, h);
	ctx.strokeStyle = '#ff5555';
	ctx.lineWidth = 4;
	ctx.strokeRect(8, 8, w - 16, h - 16);

	ctx.fillStyle = '#ff5555';
	ctx.font = '24px system-ui, sans-serif';
	ctx.textAlign = 'center';
	ctx.textBaseline = 'top';
	ctx.fillText('Level load failed', w / 2, 40);

	ctx.fillStyle = '#fff';
	ctx.font = '16px system-ui, sans-serif';
	if (err.roomId) ctx.fillText(`Offending room: ${err.roomId}`, w / 2, 80);

	ctx.font = '14px ui-monospace, monospace';
	ctx.textAlign = 'left';
	wrapText(ctx, err.message, 24, err.roomId ? 120 : 90, w - 48, 18);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {number} maxWidth
 * @param {number} lineHeight
 */
function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
	const words = text.split(' ');
	let line = '';
	let cursorY = y;
	for (const word of words) {
		const test = line ? `${line} ${word}` : word;
		if (ctx.measureText(test).width > maxWidth && line) {
			ctx.fillText(line, x, cursorY);
			line = word;
			cursorY += lineHeight;
		} else {
			line = test;
		}
	}
	if (line) ctx.fillText(line, x, cursorY);
}
