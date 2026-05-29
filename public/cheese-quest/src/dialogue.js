/**
 * Dialogue module — parses the plain-text dialogue file, owns trigger-time
 * activation, and advances/dismisses the overlay.
 *
 * Format (master spec § Dialogue source):
 *
 *   [intro]
 *   > bousey
 *   Listen up, lobster. A no-good raccoon stole all my cheese.
 *   He hid it in containers across the ocean.
 *   You're going to bring it back. Got it?
 *
 *   [level2_start]
 *   > bousey
 *   Welcome to the wreck. Watch the sharks.
 *
 * Each `[key]` block has a `> name` speaker line followed by one chunk per
 * non-blank line. A blank line OR the next `[key]` ends the entry. Lines
 * starting with `#` are comments and ignored.
 *
 * Pause semantics (master spec § Trigger points + § Story):
 *   - Activating dialogue sets `state.paused = true` so tick stops advancing.
 *   - On dismiss we shift every elapsed-time timestamp forward by the pause
 *     duration so animations/timers resume where they left off (rather than
 *     jumping by the full pause delta).
 */

const PORTRAITS = /** @type {Record<string, string>} */ ({
	bousey: '🐭',
	lobstery: '🦞',
});

/** @typedef {import('./world.js').State} State */
/** @typedef {import('./world.js').DialogueEntry} DialogueEntry */
/** @typedef {keyof import('./world.js').DialogueFlags} DialogueFlag */

/** Trigger keys that, on dismiss, set their corresponding sticky flag. */
const FLAG_FOR_TRIGGER = /** @type {Record<string, DialogueFlag>} */ ({
	intro: 'intro_seen',
	first_rock_seen: 'first_rock_seen',
});

/**
 * @param {string} text
 * @returns {Map<string, DialogueEntry>}
 */
export function parseDialogue(text) {
	/** @type {Map<string, DialogueEntry>} */
	const entries = new Map();
	/** @type {string | null} */
	let key = null;
	let name = '';
	/** @type {string[][]} */
	let variants = [];
	/** @type {string[]} */
	let currentLines = [];

	const flushVariant = () => {
		if (currentLines.length > 0) {
			variants.push(currentLines);
			currentLines = [];
		}
	};
	const flushEntry = () => {
		flushVariant();
		if (key && variants.length > 0) {
			entries.set(key, {
				name,
				portrait: PORTRAITS[name] ?? '🐭',
				variants,
			});
		}
		key = null;
		name = '';
		variants = [];
		currentLines = [];
	};

	for (const raw of text.split('\n')) {
		const trimmed = raw.trim();
		if (!trimmed) {
			flushEntry();
			continue;
		}
		if (trimmed.startsWith('#')) continue;

		const header = /^\[([^\]]+)\]$/.exec(trimmed);
		if (header) {
			flushEntry();
			key = header[1] ?? null;
			continue;
		}
		if (key === null) continue;

		if (trimmed.startsWith('>')) {
			name = trimmed.slice(1).trim();
			continue;
		}

		// `~~~` separates variants within a single entry (round-robin per trigger).
		if (/^~~~+$/.test(trimmed)) {
			flushVariant();
			continue;
		}

		currentLines.push(trimmed);
	}
	flushEntry();
	return entries;
}

/**
 * Activate the overlay for `triggerKey` if not already active and the flag
 * (if any) hasn't been set. Returns true if the dialogue actually opened.
 *
 * @param {State} state
 * @param {string} triggerKey
 * @param {number} now
 * @returns {boolean}
 */
export function triggerDialogue(state, triggerKey, now) {
	if (state.dialogue.active) return false;
	const flag = FLAG_FOR_TRIGGER[triggerKey];
	if (flag && state.flags[flag]) return false;
	const entry = state.dialogueDb.get(triggerKey);
	if (!entry || entry.variants.length === 0) return false;

	// Round-robin: pick the next variant based on how many times this trigger
	// has fired in this session.
	const counter = state.dialogueCounters.get(triggerKey) ?? 0;
	const variant = entry.variants[counter % entry.variants.length];
	state.dialogueCounters.set(triggerKey, counter + 1);
	if (!variant || variant.length === 0) return false;

	state.dialogue = {
		active: true,
		triggerKey,
		name: entry.name,
		portrait: entry.portrait,
		lines: variant.slice(),
		chunkIndex: 0,
	};
	state.paused = true;
	state.pausedAt = now;
	return true;
}

/**
 * Advance to the next chunk; if we're past the end, dismiss.
 *
 * @param {State} state
 * @param {number} now
 */
export function advanceDialogue(state, now) {
	if (!state.dialogue.active) return;
	state.dialogue.chunkIndex += 1;
	if (state.dialogue.chunkIndex >= state.dialogue.lines.length) {
		dismissDialogue(state, now);
	}
}

/**
 * Dismiss the overlay, set sticky flags, unpause, and shift all elapsed-time
 * timestamps forward by the pause duration so animations resume cleanly.
 *
 * @param {State} state
 * @param {number} now
 */
export function dismissDialogue(state, now) {
	if (!state.dialogue.active) return;
	const triggerKey = state.dialogue.triggerKey;
	if (triggerKey) {
		const flag = FLAG_FOR_TRIGGER[triggerKey];
		if (flag) state.flags[flag] = true;
	}
	state.dialogue.active = false;
	state.dialogue.triggerKey = null;

	if (state.pausedAt !== null) {
		const delta = now - state.pausedAt;
		shiftPausedTimestamps(state, delta);
	}
	state.pausedAt = null;
	state.paused = false;

	// Death dialogue → respawn now that the player has dismissed it. Order
	// matters: clear `pendingRespawn` BEFORE calling onRespawn so the respawn
	// path (which clears state, may save, etc.) sees a clean slate.
	if (state.pendingRespawn) {
		state.pendingRespawn = false;
		state.onRespawn?.();
	}

	state.onSave?.();
}

/**
 * Shift every elapsed-time timestamp forward by `delta` so that
 * `now - savedTimestamp` returns the correct elapsed game-time after a pause.
 *
 * @param {State} state
 * @param {number} delta
 */
function shiftPausedTimestamps(state, delta) {
	const l = state.lobster;
	if (l.invulnUntil > 0) l.invulnUntil += delta;
	if (l.attackBurstUntil > 0) l.attackBurstUntil += delta;
	if (l.attackCooldownUntil > 0) l.attackCooldownUntil += delta;
	if (l.sliding) l.slideStart += delta;

	for (const enemy of state.activeEnemies) {
		if (enemy.moveStart > 0) enemy.moveStart += delta;
	}
	for (const p of state.projectiles) {
		p.spawnedAt += delta;
	}
	for (const [key, expiresAt] of state.inkTiles) {
		state.inkTiles.set(key, expiresAt + delta);
	}
}
