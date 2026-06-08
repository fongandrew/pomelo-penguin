/**
 * Input + the core note-press gameplay. `pressNote` is the single entry point
 * for "a key went down" (whether from a screen tap or the computer keyboard): it
 * always plays the pitch and shows the letter (ear + eye train on every press,
 * even wrong ones — spec §1/§11), then, if a leaf is crossing the hit line,
 * scores it and fires Bronty's chomp. `attachInput` wires every listener and
 * returns a teardown for tests.
 */

import { CHOMP_DURATION, MODE, PHASE, SAD_DURATION } from './constants.js';
import { commonInfo, keyboardLayout } from './pitch.js';
import { findTargetLeaf, gradeTiming } from './scoring.js';
import { goToLevelSelect, goToPractice, setMode, setPracticeClef, startGame } from './state.js';
import { scrollSpeed, yForDia } from './view.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Leaf} Leaf */
/** @typedef {import('./ui.js').Effects} Effects */
/** @typedef {import('./audio.js').Audio} Audio */
/** @typedef {import('./scoring.js').Grade} Grade */

/**
 * Result of a press, returned for tests/debug. `grade` is null when the press
 * didn't connect with a leaf (free play, wrong note, or nothing on the line).
 *
 * @typedef {object} PressResult
 * @property {'correct' | 'wrong' | 'none'} outcome
 * @property {Grade | null} grade
 */

/**
 * Send Bronty's head lunging to the hit line at the leaf's height to chomp.
 *
 * @param {State} state
 * @param {Leaf} leaf
 * @param {boolean} perfect
 */
function chomp(state, leaf, perfect) {
	const { bronty, layout } = state;
	bronty.mode = 'chomp';
	bronty.tx = layout.hitX;
	bronty.ty = yForDia(layout, leaf.dia);
	bronty.chompUntil = state.clock + CHOMP_DURATION;
	bronty.perfect = perfect;
}

/** Accidental → its symbol for the floating letter popup. @type {Record<string, string>} */
const ACC_MARK = { '#': '♯', b: '♭' };

/**
 * Push the always-on letter popup for a press. When the press matches the leaf
 * being judged, use the song's spelling (so a B♭ reads "B♭", not the keyboard's
 * "A♯"); otherwise fall back to the note's common spelling (B♭ over A♯).
 *
 * @param {State} state
 * @param {number} midi
 * @param {Leaf | null} leaf
 */
function pushPressPopup(state, midi, leaf) {
	if (leaf && leaf.midi === midi) {
		const letter = leaf.letter + (ACC_MARK[leaf.acc] ?? '');
		state.popups.push({ letter, dia: leaf.dia, born: state.clock });
	} else {
		const c = commonInfo(midi);
		state.popups.push({ letter: c.label, dia: c.dia, born: state.clock });
	}
}

/**
 * Handle one note-on. Always audible + labelled; scored only if it lands on a
 * crossing leaf during PLAY.
 *
 * @param {State} state
 * @param {number} midi
 * @param {Effects} effects
 * @param {Audio} audio
 * @returns {PressResult}
 */
export function pressNote(state, midi, effects, audio) {
	audio.ensure();
	audio.playNote(midi);

	// Free play: optionally show where the note sits on the staff, never score.
	if (state.phase === PHASE.PRACTICE) {
		if (state.showStaff) {
			const c = commonInfo(midi);
			state.popups.push({ letter: c.label, dia: c.dia, born: state.clock });
			state.marks.push({ dia: c.dia, born: state.clock });
		}
		return { outcome: 'none', grade: null };
	}

	if (state.phase !== PHASE.PLAY) {
		const c = commonInfo(midi);
		state.popups.push({ letter: c.label, dia: c.dia, born: state.clock });
		return { outcome: 'none', grade: null };
	}

	// Find the leaf this press is judged against (mode-specific) so the always-on
	// letter popup can show the song's spelling on a match (e.g. "B♭", not "A♯").
	const turn = state.mode === MODE.TURN;
	const speed = scrollSpeed(state.view, state.layout, state.travelSec);
	const target = turn
		? (state.leaves[state.currentIndex] ?? null)
		: findTargetLeaf(state.leaves, state.layout, speed, state.clock);
	pushPressPopup(state, midi, target);

	// Turn mode: judge against the single note waiting at the line, no timing.
	if (turn) return pressTurn(state, midi, effects);

	if (!target) return { outcome: 'none', grade: null };

	if (midi === target.midi) {
		const grade = gradeTiming(Math.abs(target.tAtLine - state.clock));
		const perfect = grade === 'perfect';
		target.state = 'hit';
		target.eatT = state.clock;
		target.perfect = perfect;
		state.score += 1;
		state.streak += 1;
		state.bestStreak = Math.max(state.bestStreak, state.streak);
		chomp(state, target, perfect);
		if (perfect) audio.sparkle();
		effects.setScore(state.score);
		effects.setStreak(state.streak);
		return { outcome: 'correct', grade };
	}

	// Wrong note while a leaf was on the line — break the streak, sadden Bronty.
	state.streak = 0;
	state.bronty.sadUntil = state.clock + SAD_DURATION;
	effects.setStreak(0);
	return { outcome: 'wrong', grade: null };
}

/**
 * Turn-mode press: the note at `currentIndex` waits at the line. A correct key
 * eats it and advances the cursor; a wrong key breaks the streak and "spoils"
 * the note (the note stays put — unlimited time to hunt for it). Since every
 * note is eventually eaten, only a clean (first-try, un-spoiled) note scores —
 * that's what makes the score reflect skill rather than always maxing out.
 *
 * @param {State} state
 * @param {number} midi
 * @param {Effects} effects
 * @returns {PressResult}
 */
function pressTurn(state, midi, effects) {
	const current = state.leaves[state.currentIndex];
	if (!current) return { outcome: 'none', grade: null };

	if (midi === current.midi) {
		const clean = !state.currentSpoiled;
		current.state = 'hit';
		current.eatT = state.clock;
		current.perfect = clean;
		if (clean) {
			state.score += 1;
			state.streak += 1;
			state.bestStreak = Math.max(state.bestStreak, state.streak);
		}
		chomp(state, current, clean);
		state.currentIndex += 1;
		state.currentSpoiled = false;
		// Hold the queue until Bronty starts pulling his neck back (end of the
		// chomp), so the next note doesn't slide into him while he's still eating.
		state.turnHoldUntil = state.clock + CHOMP_DURATION;
		effects.setScore(state.score);
		effects.setStreak(state.streak);
		return { outcome: 'correct', grade: 'hit' };
	}

	state.streak = 0;
	state.currentSpoiled = true;
	state.bronty.sadUntil = state.clock + SAD_DURATION;
	effects.setStreak(0);
	return { outcome: 'wrong', grade: null };
}

/**
 * @typedef {object} InputTargets
 * @property {State} state
 * @property {Effects} effects
 * @property {Audio} audio
 * @property {HTMLElement} keyboard The container holding the key elements (data-midi).
 * @property {HTMLElement | null} levelGrid The level-select grid (cards carry data-level).
 * @property {HTMLElement | null} modeSeg The mode segmented control (buttons carry data-mode).
 * @property {HTMLElement | null} backBtn In-game HUD back button → the song picker.
 * @property {HTMLElement | null} againBtn Results "Play again" → replays the current level.
 * @property {HTMLElement | null} levelsBtn Results "Levels" → back to the picker.
 * @property {HTMLElement | null} practiceBtn Picker "Free Play" → practice mode.
 * @property {HTMLElement | null} practiceBackBtn Practice "Songs" → back to the picker.
 * @property {HTMLElement | null} practiceClefSeg Practice clef segmented control (data-clef).
 * @property {HTMLElement | null} muteBtn HUD mute toggle.
 * @property {HTMLInputElement | null} volumeSlider Master volume slider.
 */

/**
 * Wire all input listeners (screen keys via pointer events, computer keys via
 * KEYMAP, the level-select grid, and the navigation buttons). Returns a teardown
 * that removes every listener.
 *
 * @param {InputTargets} targets
 * @returns {() => void}
 */
export function attachInput({
	state,
	effects,
	audio,
	keyboard,
	levelGrid,
	modeSeg,
	backBtn,
	againBtn,
	levelsBtn,
	practiceBtn,
	practiceBackBtn,
	practiceClefSeg,
	muteBtn,
	volumeSlider,
}) {
	/** @type {Array<() => void>} */
	const cleanups = [];
	/**
	 * @param {EventTarget} target
	 * @param {string} type
	 * @param {EventListener} handler
	 * @param {AddEventListenerOptions} [options]
	 */
	const on = (target, type, handler, options) => {
		target.addEventListener(type, handler, options);
		cleanups.push(() => target.removeEventListener(type, handler, options));
	};

	/** Computer keys currently held, to swallow OS auto-repeat. @type {Set<number>} */
	const held = new Set();

	/**
	 * @param {Event} e
	 * @returns {number | null} The midi of the key element under the event, or null.
	 */
	const midiFromEvent = (e) => {
		const el = /** @type {HTMLElement | null} */ (e.target);
		const key = el?.closest?.('[data-midi]');
		if (!(key instanceof HTMLElement)) return null;
		const midi = Number(key.dataset['midi']);
		return Number.isFinite(midi) ? midi : null;
	};

	/** @param {Event} e */
	const onPointerDown = (e) => {
		const midi = midiFromEvent(e);
		if (midi === null) return;
		e.preventDefault();
		effects.keyDown(midi, true);
		pressNote(state, midi, effects, audio);
		const pe = /** @type {PointerEvent} */ (e);
		/** @type {HTMLElement} */ (e.target).setPointerCapture?.(pe.pointerId);
	};
	/** @param {Event} e */
	const onPointerUp = (e) => {
		const midi = midiFromEvent(e);
		if (midi !== null) effects.keyDown(midi, false);
	};
	on(keyboard, 'pointerdown', onPointerDown);
	on(keyboard, 'pointerup', onPointerUp);
	on(keyboard, 'pointercancel', onPointerUp);

	/** @param {Event} e */
	const onKeyDown = (e) => {
		const ke = /** @type {KeyboardEvent} */ (e);
		const midi = keyMidi(ke, state.clef);
		if (midi === null) return;
		if (held.has(midi)) return;
		held.add(midi);
		effects.keyDown(midi, true);
		pressNote(state, midi, effects, audio);
	};
	/** @param {Event} e */
	const onKeyUp = (e) => {
		const ke = /** @type {KeyboardEvent} */ (e);
		const midi = keyMidi(ke, state.clef);
		if (midi === null) return;
		held.delete(midi);
		effects.keyDown(midi, false);
	};
	on(window, 'keydown', onKeyDown);
	on(window, 'keyup', onKeyUp);

	/**
	 * Bind a button to an action on both click and touchstart (the latter so it
	 * fires before the synthetic click on mobile).
	 *
	 * @param {HTMLElement | null} btn
	 * @param {() => void} action
	 */
	const onButton = (btn, action) => {
		if (!btn) return;
		/** @param {Event} e */
		const handler = (e) => {
			e.preventDefault();
			e.stopPropagation();
			audio.ensure();
			action();
		};
		on(btn, 'click', handler);
		on(btn, 'touchstart', handler, { passive: false });
	};

	// In-game back + results "Songs" return to the picker; "Play again" replays.
	onButton(backBtn, () => goToLevelSelect(state, effects));
	onButton(againBtn, () => startGame(state, effects));
	onButton(levelsBtn, () => goToLevelSelect(state, effects));
	onButton(practiceBtn, () => goToPractice(state, effects));
	onButton(practiceBackBtn, () => goToLevelSelect(state, effects));

	/**
	 * Wire a segmented control: a delegated click reads the chosen option from a
	 * `data-<attr>` on the clicked button and runs `pick`.
	 *
	 * @param {HTMLElement | null} seg
	 * @param {string} attr
	 * @param {(value: string) => void} pick
	 */
	const onSegment = (seg, attr, pick) => {
		if (!seg) return;
		/** @param {Event} e */
		const handler = (e) => {
			const el = /** @type {HTMLElement | null} */ (e.target);
			const btn = el?.closest?.(`[data-${attr}]`);
			if (!(btn instanceof HTMLElement)) return;
			e.preventDefault();
			audio.ensure();
			const value = btn.dataset[attr];
			if (value) pick(value);
		};
		on(seg, 'click', handler);
	};

	onSegment(modeSeg, 'mode', (value) =>
		setMode(state, effects, value === 'time' ? 'time' : 'turn'),
	);
	onSegment(practiceClefSeg, 'clef', (value) =>
		setPracticeClef(state, effects, value === 'bass' ? 'bass' : 'treble'),
	);

	// Mute toggle — flips audio, persists, and updates the button glyph.
	onButton(muteBtn, () => {
		const muted = !audio.isMuted();
		audio.setMuted(muted);
		effects.writeMuted(muted);
		effects.setMuteUI(muted);
	});

	// Volume slider (0..100 → 0..1), persisted; a non-zero volume also unmutes.
	if (volumeSlider) {
		/** @param {Event} _e */
		const onVolume = (_e) => {
			const v = Number(volumeSlider.value) / 100;
			audio.ensure();
			audio.setVolume(v);
			effects.writeVolume(v);
			if (v > 0 && audio.isMuted()) {
				audio.setMuted(false);
				effects.writeMuted(false);
				effects.setMuteUI(false);
			}
		};
		on(volumeSlider, 'input', onVolume);
	}

	// Picking an unlocked level card starts that level.
	if (levelGrid) {
		/** @param {Event} e */
		const onPick = (e) => {
			const el = /** @type {HTMLElement | null} */ (e.target);
			const card = el?.closest?.('[data-level]');
			if (!(card instanceof HTMLElement)) return;
			e.preventDefault();
			audio.ensure();
			const levelId = Number(card.dataset['level']);
			if (Number.isFinite(levelId)) startGame(state, effects, levelId);
		};
		on(levelGrid, 'click', onPick);
	}

	return () => {
		for (const cleanup of cleanups) cleanup();
	};
}

/**
 * Map a keyboard event to a MIDI note via the active clef's keymap, or null if
 * it's not a piano key. Ignored when a modifier is held so browser shortcuts
 * still work. Clef-aware so the same physical keys play bass or treble depending
 * on the level.
 *
 * @param {KeyboardEvent} e
 * @param {import('./view.js').Clef} clef
 * @returns {number | null}
 */
function keyMidi(e, clef) {
	if (e.ctrlKey || e.metaKey || e.altKey) return null;
	const midi = keyboardLayout(clef).keymap[e.key.toLowerCase()];
	return midi === undefined ? null : midi;
}
