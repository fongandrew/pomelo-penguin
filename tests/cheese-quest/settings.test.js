import { beforeEach, describe, expect, it } from 'vitest';

import { loadSettings, saveSettings } from '../../public/cheese-quest/src/settings.js';

const KEY = 'cheeseQuest:settings:v1';

describe('settings', () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it('returns defaults when nothing is stored', () => {
		expect(loadSettings()).toEqual({ useEmoji: false });
	});

	it('round-trips useEmoji=true', () => {
		saveSettings({ useEmoji: true });
		expect(loadSettings()).toEqual({ useEmoji: true });
	});

	it('falls back to defaults on a corrupt blob', () => {
		localStorage.setItem(KEY, 'not json');
		expect(loadSettings()).toEqual({ useEmoji: false });
	});

	it('ignores unexpected types', () => {
		localStorage.setItem(KEY, JSON.stringify({ useEmoji: 'yes' }));
		expect(loadSettings()).toEqual({ useEmoji: false });
	});
});
