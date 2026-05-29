/**
 * Global (cross-profile) game settings — display preferences that persist on
 * the device, not the player. Stored in a separate localStorage key from the
 * per-profile save blob so a toggle doesn't pollute every profile.
 */

const SETTINGS_KEY = 'cheeseQuest:settings:v1';

/**
 * @typedef {object} Settings
 * @property {boolean} useEmoji  Force the renderer to use emoji even when sprite art is loaded.
 */

/** @returns {Settings} */
function defaults() {
	return { useEmoji: false };
}

/** @returns {Settings} */
export function loadSettings() {
	const out = defaults();
	let raw;
	try {
		raw = localStorage.getItem(SETTINGS_KEY);
	} catch {
		return out;
	}
	if (!raw) return out;
	try {
		const parsed = JSON.parse(raw);
		if (parsed && typeof parsed === 'object' && typeof parsed.useEmoji === 'boolean') {
			out.useEmoji = parsed.useEmoji;
		}
	} catch {
		// Ignore parse errors — fall through to defaults.
	}
	return out;
}

/** @param {Settings} settings */
export function saveSettings(settings) {
	try {
		localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
	} catch {
		// Quota / disabled storage — silently swallow.
	}
}
