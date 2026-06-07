import { beforeEach, describe, expect, it } from 'vitest';

import { MODE, PHASE } from '../../public/bronty-notes/src/constants.js';
import { pressNote } from '../../public/bronty-notes/src/input.js';
import { hitWindowSec } from '../../public/bronty-notes/src/scoring.js';
import { resetGame } from '../../public/bronty-notes/src/state.js';
import { endSong, update } from '../../public/bronty-notes/src/update.js';
import { scrollSpeed } from '../../public/bronty-notes/src/view.js';
import { makeState, stubAudio, stubEffects } from './helpers.js';

/**
 * A state mid-run in a given mode (defaults to the timed mode, which most of
 * these tests exercise).
 *
 * @param {import('../../public/bronty-notes/src/state.js').Mode} [mode]
 * @returns {{ state: import('../../public/bronty-notes/src/state.js').State, effects: any, audio: any }}
 */
function playing(mode = MODE.TIME) {
	const state = makeState();
	const effects = stubEffects();
	resetGame(state, effects, 1);
	state.mode = mode;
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
});

describe('turn mode', () => {
	it('advances the cursor on a correct press regardless of timing', () => {
		const { state, effects, audio } = playing(MODE.TURN);
		const first = state.leaves[0];
		if (!first) throw new Error('no leaf');
		state.clock = 999; // timing is irrelevant in turn mode

		const res = pressNote(state, first.midi, effects, audio);
		expect(res).toEqual({ outcome: 'correct', grade: 'hit' });
		expect(state.score).toBe(1);
		expect(state.streak).toBe(1);
		expect(state.currentIndex).toBe(1);
		expect(first.state).toBe('hit');
		// No timing → no sparkle in turn mode.
		expect(audio.sparkle).not.toHaveBeenCalled();
	});

	it('breaks the streak but keeps the cursor put on a wrong press', () => {
		const { state, effects, audio } = playing(MODE.TURN);
		state.streak = 5;
		const first = state.leaves[0];
		if (!first) throw new Error('no leaf');
		const wrong = first.midi === 60 ? 62 : 60;

		const res = pressNote(state, wrong, effects, audio);
		expect(res.outcome).toBe('wrong');
		expect(state.streak).toBe(0);
		expect(state.currentSpoiled).toBe(true);
		expect(state.currentIndex).toBe(0); // still waiting on the same note
		expect(first.state).toBe('pending');
	});

	it('only scores a note eaten cleanly (no wrong press) — still advances if spoiled', () => {
		const { state, effects, audio } = playing(MODE.TURN);
		const first = state.leaves[0];
		const second = state.leaves[1];
		if (!first || !second) throw new Error('missing leaves');
		const wrong = first.midi === 60 ? 62 : 60;

		// Fumble the first note, then get it right: it's eaten but earns nothing.
		pressNote(state, wrong, effects, audio);
		pressNote(state, first.midi, effects, audio);
		expect(state.currentIndex).toBe(1);
		expect(state.score).toBe(0);
		expect(state.streak).toBe(0);
		expect(state.currentSpoiled).toBe(false); // reset for the next note

		// Nail the second note first try: it scores.
		pressNote(state, second.midi, effects, audio);
		expect(state.score).toBe(1);
		expect(state.streak).toBe(1);
	});

	it('holds the queue while Bronty chomps, then advances it', () => {
		const { state, effects, audio } = playing(MODE.TURN);
		// Settle the cursor onto the first note.
		for (let i = 0; i < 30; i++) update(state, 0.05, effects);
		const settled = state.turnScroll;
		expect(settled).toBeCloseTo(0, 1);

		const first = state.leaves[0];
		if (!first) throw new Error('no leaf');
		pressNote(state, first.midi, effects, audio);
		expect(state.currentIndex).toBe(1);
		expect(state.turnHoldUntil).toBeGreaterThan(state.clock);

		// Mid-chomp: the queue stays put (next note doesn't slide into Bronty).
		update(state, 0.05, effects);
		expect(state.turnScroll).toBeCloseTo(settled, 1);

		// Once the hold elapses, the cursor eases toward the next note.
		for (let i = 0; i < 30; i++) update(state, 0.05, effects);
		expect(state.turnScroll).toBeGreaterThan(0.5);
	});

	it('never retires a note for time (no misses), and ends after the last note', () => {
		const { state, effects } = playing(MODE.TURN);
		// A long idle tick must not miss anything.
		update(state, 5, effects);
		expect(state.leaves.every((l) => l.state === 'pending')).toBe(true);
		expect(state.phase).toBe(PHASE.PLAY);

		// Eat every note, then let the end delay elapse.
		state.currentIndex = state.leaves.length;
		update(state, 0.016, effects); // sets turnEndAt
		update(state, 1, effects); // past the delay → results
		expect(state.phase).toBe(PHASE.OVER);
	});
});
