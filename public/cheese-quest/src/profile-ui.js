/**
 * Boot menu, save list, level picker, and in-game settings menu wiring. All
 * DOM-side; talks to save.js for persistence. Profile names are auto-generated
 * "Save N" — there is no text-input flow. Players don't have to label their
 * saves; the picker disambiguates by level + last-played time.
 */

import { createProfile, deleteProfile, loadAll, setLastUsed } from './save.js';

/** @typedef {import('./save.js').Profile} Profile */
/** @typedef {import('./save.js').SaveBlob} SaveBlob */

/**
 * @typedef {object} BootResult
 * @property {SaveBlob} blob
 * @property {Profile} profile
 * @property {'continue' | 'new'} action
 */

/**
 * Show the boot menu and resolve with the chosen profile. The flow:
 *   - No saves yet → just a "New game" button.
 *   - One+ saves → "Continue?" prompt + a row per save (most-recent first,
 *     visually highlighted) + "New game" button. Each save row carries its
 *     own delete button.
 *
 * @returns {Promise<BootResult>}
 */
export function presentBootMenu() {
	return new Promise((resolve) => {
		const els = findBootElements();
		const blob = loadAll();
		if (!els) {
			// DOM missing — fall through to an auto-created save so the game still boots.
			const profile = createProfile(blob);
			resolve({ blob, profile, action: 'new' });
			return;
		}

		const finish = (
			/** @type {Profile} */ profile,
			/** @type {'continue' | 'new'} */ action,
		) => {
			setLastUsed(blob, profile.id);
			els.root.classList.add('hidden');
			resolve({ blob, profile, action });
		};

		const rerender = () => {
			const profiles = sortByRecency(Object.values(blob.profiles));
			if (profiles.length > 0) {
				els.continueBlock.classList.remove('hidden');
				renderSaveList(els.list, blob, (profile) => finish(profile, 'continue'), rerender);
			} else {
				els.continueBlock.classList.add('hidden');
				els.list.replaceChildren();
			}
		};

		rerender();
		els.root.classList.remove('hidden');

		els.newGameBtn.onclick = () => {
			const profile = createProfile(blob);
			finish(profile, 'new');
		};
	});
}

/**
 * Show the save list overlay. Resolves with the chosen profile, or null if
 * the player canceled.
 *
 * @param {SaveBlob} blob
 * @returns {Promise<Profile | null>}
 */
export function presentSaveList(blob) {
	return new Promise((resolve) => {
		const els = findSaveListElements();
		if (!els) {
			resolve(null);
			return;
		}

		const rerender = () => {
			renderSaveList(
				els.list,
				blob,
				(profile) => {
					els.root.classList.add('hidden');
					resolve(profile);
				},
				rerender,
			);
		};

		rerender();
		els.cancelBtn.onclick = () => {
			els.root.classList.add('hidden');
			resolve(null);
		};
		els.root.classList.remove('hidden');
	});
}

/**
 * Show the level picker. Resolves with the chosen 1|2|3 or null on cancel.
 * Levels above `maxLevel` render disabled (so a kid on level 1 can't jump
 * straight to level 3 from the menu).
 *
 * @param {1 | 2 | 3} maxLevel
 * @returns {Promise<1 | 2 | 3 | null>}
 */
export function presentLevelPicker(maxLevel) {
	return new Promise((resolve) => {
		const root = document.getElementById('level-picker');
		const cancel = document.getElementById('level-picker-cancel');
		if (!root || !cancel) {
			resolve(null);
			return;
		}
		const buttons = root.querySelectorAll('button[data-level]');
		const close = (/** @type {1 | 2 | 3 | null} */ value) => {
			root.classList.add('hidden');
			resolve(value);
		};
		for (const btn of buttons) {
			const button = /** @type {HTMLButtonElement} */ (btn);
			const n = parseInt(button.dataset['level'] ?? '0', 10);
			const unlocked = n >= 1 && n <= maxLevel;
			button.disabled = !unlocked;
			button.classList.toggle('locked', !unlocked);
			button.onclick = () => {
				if (!unlocked) return;
				if (n === 1 || n === 2 || n === 3) close(n);
			};
		}
		/** @type {HTMLButtonElement} */ (cancel).onclick = () => close(null);
		root.classList.remove('hidden');
	});
}

/**
 * @param {HTMLElement} list
 * @param {SaveBlob} blob
 * @param {(p: Profile) => void} onChoose
 * @param {() => void} onChange
 */
function renderSaveList(list, blob, onChoose, onChange) {
	list.replaceChildren();
	const profiles = sortByRecency(Object.values(blob.profiles));
	for (const profile of profiles) {
		const li = document.createElement('li');

		const play = document.createElement('button');
		play.type = 'button';
		play.className = 'profile-play';
		if (profile.id === blob.lastUsedProfileId) play.classList.add('preselected');
		play.dataset['testid'] = 'profile-play';
		play.dataset['profileId'] = profile.id;

		const nameEl = document.createElement('span');
		nameEl.textContent = profile.name;
		const metaEl = document.createElement('span');
		metaEl.className = 'profile-play-meta';
		metaEl.textContent = formatProfileMeta(profile);
		play.append(nameEl, metaEl);
		play.addEventListener('click', () => onChoose(profile));

		const del = document.createElement('button');
		del.type = 'button';
		del.className = 'profile-delete';
		del.dataset['testid'] = 'profile-delete';
		del.dataset['profileId'] = profile.id;
		del.setAttribute('aria-label', `Delete ${profile.name}`);
		del.textContent = '✕';
		del.addEventListener('click', () => {
			if (!confirm(`Delete ${profile.name}? Their progress is gone.`)) return;
			deleteProfile(blob, profile.id);
			onChange();
		});

		li.append(play, del);
		list.appendChild(li);
	}
}

/**
 * @param {Profile} profile
 */
function formatProfileMeta(profile) {
	const lvl = formatLevelLabel(profile);
	const when = formatRelativeTime(profile.updatedAt ?? profile.createdAt);
	return `${lvl} · ${when}`;
}

/**
 * @param {Profile} profile
 */
function formatLevelLabel(profile) {
	if (profile.completed || profile.currentLevel === 'completed') return 'Completed';
	return `Level ${profile.currentLevel}`;
}

/**
 * @param {number} ms  Epoch ms.
 */
function formatRelativeTime(ms) {
	const delta = Math.max(0, Date.now() - ms);
	const minutes = Math.floor(delta / 60000);
	if (minutes < 1) return 'just now';
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} hr ago`;
	const days = Math.floor(hours / 24);
	if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
	return new Date(ms).toLocaleDateString();
}

/**
 * @param {Profile[]} profiles
 */
function sortByRecency(profiles) {
	return profiles.slice().sort((a, b) => {
		const at = a.updatedAt ?? a.createdAt;
		const bt = b.updatedAt ?? b.createdAt;
		return bt - at;
	});
}

/** @returns {{ root: HTMLElement, continueBlock: HTMLElement, list: HTMLElement, newGameBtn: HTMLButtonElement } | null} */
function findBootElements() {
	const root = document.getElementById('boot-menu');
	const continueBlock = document.getElementById('boot-continue-block');
	const list = document.getElementById('boot-save-list');
	const newGameBtn = /** @type {HTMLButtonElement | null} */ (
		document.getElementById('boot-new-game')
	);
	if (!root || !continueBlock || !list || !newGameBtn) {
		return null;
	}
	return { root, continueBlock, list, newGameBtn };
}

/** @returns {{ root: HTMLElement, list: HTMLElement, cancelBtn: HTMLButtonElement } | null} */
function findSaveListElements() {
	const root = document.getElementById('save-list-overlay');
	const list = document.getElementById('save-list');
	const cancelBtn = /** @type {HTMLButtonElement | null} */ (
		document.getElementById('save-list-cancel')
	);
	if (!root || !list || !cancelBtn) return null;
	return { root, list, cancelBtn };
}

/**
 * @typedef {object} SettingsHandlers
 * @property {() => void} onLoadGame
 * @property {() => void} onNewGame
 * @property {() => void} onRestartLevel
 * @property {() => void} onSwitchLevel
 * @property {() => boolean} getUseEmoji
 * @property {(next: boolean) => void} onToggleUseEmoji
 */

/**
 * Wire the in-game ⚙ button to a 5-option menu. The handlers fire when the
 * player picks an option; this module just toggles overlay visibility.
 *
 * @param {() => Profile | null} getCurrentProfile
 * @param {SettingsHandlers} handlers
 * @returns {() => void} teardown
 */
export function installSettingsMenu(getCurrentProfile, handlers) {
	const trigger = document.getElementById('hud-settings');
	const menu = document.getElementById('settings-menu');
	const nameLabel = document.getElementById('settings-current-name');
	const load = document.getElementById('settings-load');
	const newGame = document.getElementById('settings-new');
	const restart = document.getElementById('settings-restart');
	const switchLevel = document.getElementById('settings-switch-level');
	const close = document.getElementById('settings-close');
	const emojiToggle = /** @type {HTMLInputElement | null} */ (
		document.getElementById('settings-use-emoji')
	);

	if (
		!trigger ||
		!menu ||
		!nameLabel ||
		!load ||
		!newGame ||
		!restart ||
		!switchLevel ||
		!close
	) {
		return () => {};
	}

	const open = () => {
		const profile = getCurrentProfile();
		nameLabel.textContent = profile ? profile.name : 'Game menu';
		if (emojiToggle) emojiToggle.checked = handlers.getUseEmoji();
		menu.classList.remove('hidden');
	};
	const hide = () => {
		menu.classList.add('hidden');
	};

	const onTrigger = () => open();
	const onClose = () => hide();
	const onLoad = () => {
		hide();
		handlers.onLoadGame();
	};
	const onNewGameClick = () => {
		const profile = getCurrentProfile();
		if (
			!confirm(
				profile
					? `Start a new save? Your current save (${profile.name}) stays in the load list.`
					: 'Start a new save?',
			)
		) {
			return;
		}
		hide();
		handlers.onNewGame();
	};
	const onRestart = () => {
		if (!confirm('Restart the current level? Cheese, defeated enemies, and rocks reset.')) {
			return;
		}
		hide();
		handlers.onRestartLevel();
	};
	const onSwitch = () => {
		hide();
		handlers.onSwitchLevel();
	};

	const onEmojiToggle = () => {
		if (!emojiToggle) return;
		handlers.onToggleUseEmoji(emojiToggle.checked);
	};

	trigger.addEventListener('click', onTrigger);
	close.addEventListener('click', onClose);
	load.addEventListener('click', onLoad);
	newGame.addEventListener('click', onNewGameClick);
	restart.addEventListener('click', onRestart);
	switchLevel.addEventListener('click', onSwitch);
	if (emojiToggle) emojiToggle.addEventListener('change', onEmojiToggle);

	return () => {
		trigger.removeEventListener('click', onTrigger);
		close.removeEventListener('click', onClose);
		load.removeEventListener('click', onLoad);
		newGame.removeEventListener('click', onNewGameClick);
		restart.removeEventListener('click', onRestart);
		switchLevel.removeEventListener('click', onSwitch);
		if (emojiToggle) emojiToggle.removeEventListener('change', onEmojiToggle);
	};
}
