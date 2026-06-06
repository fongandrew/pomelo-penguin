import { beforeEach, describe, expect, it } from 'vitest';

import { PHASE } from '../../public/bronty-notes/src/constants.js';
import { pressNote } from '../../public/bronty-notes/src/input.js';
import { hitWindowSec } from '../../public/bronty-notes/src/scoring.js';
import { resetGame } from '../../public/bronty-notes/src/state.js';
import { endSong, update } from '../../public/bronty-notes/src/update.js';
import { scrollSpeed } from '../../public/bronty-notes/src/view.js';
import { makeState, stubAudio, stubEffects } from './helpers.js';

/** @returns {{ state: import('../../public/bronty-notes/src/state.js').State, effects: any, audio: any }} */
function playing() {
	const state = makeState();
	const effects = stubEffects();
	resetGame(state, effects, 1);
	state.phase = PHASE.PLAY;
	return { state, effects, audio: stubAudio() };
}

describe('pressNote', () => {
	/** @type {ReturnType<typeof playing>} */
	let ctx;
	beforeEach(() => {
		ctx = playing();
	});

	it('always plays the pitch and shows a letter, even off a leaf', () => {
		const { state, effects, audio } = ctx;
		state.clock = 1.0; // during the lead-in, no leaf near the line yet
		const before = state.popups.length;
		const res = pressNote(state, 60, effects, audio);
		expect(audio.playNote).toHaveBeenCalledWith(60);
		expect(state.popups.length).toBe(before + 1);
		expect(res.outcome).toBe('none');
	});

	it('scores a correct press on the crossing leaf: +1 score, +1 streak, chomp', () => {
		const { state, effects, audio } = ctx;
		const target = state.leaves[0];
		if (!target) throw new Error('no leaf');
		state.clock = target.tAtLine; // dead-on the beat
		const res = pressNote(state, target.midi, effects, audio);

		expect(res).toEqual({ outcome: 'correct', grade: 'perfect' });
		expect(state.score).toBe(1);
		expect(state.streak).toBe(1);
		expect(state.bestStreak).toBe(1);
		expect(target.state).toBe('hit');
		expect(state.bronty.mode).toBe('chomp');
		expect(audio.sparkle).toHaveBeenCalled();
		expect(effects.setScore).toHaveBeenLastCalledWith(1);
	});

	it('breaks the streak on a wrong note while a leaf is on the line', () => {
		const { state, effects, audio } = ctx;
		const target = state.leaves[0];
		if (!target) throw new Error('no leaf');
		state.streak = 4;
		state.clock = target.tAtLine;
		const wrong = target.midi === 60 ? 62 : 60;
		const res = pressNote(state, wrong, effects, audio);

		expect(res.outcome).toBe('wrong');
		expect(state.streak).toBe(0);
		expect(state.score).toBe(0);
		expect(state.bronty.sadUntil).toBeGreaterThan(state.clock);
		expect(effects.setStreak).toHaveBeenLastCalledWith(0);
	});

	it('does not score when not in PLAY (menu free-play)', () => {
		const { state, effects, audio } = ctx;
		state.phase = PHASE.MENU;
		const target = state.leaves[0];
		if (!target) throw new Error('no leaf');
		state.clock = target.tAtLine;
		const res = pressNote(state, target.midi, effects, audio);
		expect(res.outcome).toBe('none');
		expect(state.score).toBe(0);
	});
});

describe('pressNote — practice mode', () => {
	it('marks the staff position when show-staff is on, never scores', () => {
		const { state, effects, audio } = playing();
		state.phase = PHASE.PRACTICE;
		state.showStaff = true;
		const res = pressNote(state, 64, effects, audio);
		expect(audio.playNote).toHaveBeenCalledWith(64);
		expect(res.outcome).toBe('none');
		expect(state.marks).toHaveLength(1);
		expect(state.popups).toHaveLength(1);
		expect(state.score).toBe(0);
	});

	it('plays sound but shows nothing on the staff when show-staff is off', () => {
		const { state, effects, audio } = playing();
		state.phase = PHASE.PRACTICE;
		state.showStaff = false;
		pressNote(state, 64, effects, audio);
		expect(audio.playNote).toHaveBeenCalledWith(64);
		expect(state.marks).toHaveLength(0);
		expect(state.popups).toHaveLength(0);
	});
});

describe('update — miss detection', () => {
	it('retires a leaf that drifts past uneaten and breaks the streak', () => {
		const { state, effects } = playing();
		const leaf = state.leaves[0];
		if (!leaf) throw new Error('no leaf');
		state.streak = 3;
		state.clock = leaf.tAtLine;
		const speed = scrollSpeed(state.view, state.layout);
		const window = hitWindowSec(state.layout, speed);

		update(state, window + 0.05, effects);

		expect(leaf.state).toBe('missed');
		expect(state.streak).toBe(0);
		expect(state.bronty.sadUntil).toBeGreaterThan(state.clock - 1);
	});

	it('does nothing outside PLAY', () => {
		const { state, effects } = playing();
		state.phase = PHASE.MENU;
		const c = state.clock;
		update(state, 1, effects);
		expect(state.clock).toBe(c);
	});
});

describe('endSong', () => {
	it('flips to OVER, persists a new best, and shows results', () => {
		const { state, effects } = playing();
		state.bestStreak = 7;
		endSong(state, effects);

		expect(state.phase).toBe(PHASE.OVER);
		expect(effects.writeBest).toHaveBeenCalledWith(state.levelId, 7);
		expect(effects.showResults).toHaveBeenCalledWith(
			expect.objectContaining({ bestStreak: 7, isNewBest: true }),
		);
	});

	it('does not flag a new best when the stored best is higher', () => {
		const { state } = playing();
		const effects = stubEffects({ readBest: () => 99 });
		state.bestStreak = 3;
		endSong(state, effects);
		expect(effects.writeBest).not.toHaveBeenCalled();
		expect(effects.showResults).toHaveBeenCalledWith(
			expect.objectContaining({ isNewBest: false }),
		);
	});

	it('unlocks the next level when clearing a level for the first time', () => {
		const { state, effects } = playing(); // readUnlocked → 1, levelId 1
		endSong(state, effects);
		expect(effects.writeUnlocked).toHaveBeenCalledWith(2);
		expect(effects.showResults).toHaveBeenCalledWith(
			expect.objectContaining({ unlockedNext: true }),
		);
	});

	it('does not re-unlock when the next level is already unlocked', () => {
		const { state } = playing();
		const effects = stubEffects({ readUnlocked: () => 4 });
		endSong(state, effects);
		expect(effects.writeUnlocked).not.toHaveBeenCalled();
		expect(effects.showResults).toHaveBeenCalledWith(
			expect.objectContaining({ unlockedNext: false }),
		);
	});
});
