/**
 * Input + the core note-press gameplay. `pressNote` is the single entry point
 * for "a key went down" (whether from a screen tap or the computer keyboard): it
 * always plays the pitch and shows the letter (ear + eye train on every press,
 * even wrong ones — spec §1/§11), then, if a leaf is crossing the hit line,
 * scores it and fires Bronty's chomp. `attachInput` wires every listener and
 * returns a teardown for tests.
 */

import { CHOMP_DURATION, PHASE, SAD_DURATION } from './constants.js';
import { KEYMAP, MIDI_INFO } from './pitch.js';
import { findTargetLeaf, gradeTiming } from './scoring.js';
import { startGame } from './state.js';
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

	const info = MIDI_INFO[midi];
	if (info) state.popups.push({ letter: info.letter, dia: info.dia, born: state.clock });

	if (state.phase !== PHASE.PLAY) return { outcome: 'none', grade: null };

	const speed = scrollSpeed(state.view, state.layout);
	const target = findTargetLeaf(state.leaves, state.layout, speed, state.clock);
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
 * @typedef {object} InputTargets
 * @property {State} state
 * @property {Effects} effects
 * @property {Audio} audio
 * @property {HTMLElement} keyboard The container holding the key elements (data-midi).
 * @property {HTMLElement | null} startBtn
 * @property {HTMLElement | null} againBtn
 */

/**
 * Wire all input listeners (screen keys via pointer events, computer keys via
 * KEYMAP, and the start/again buttons). Returns a teardown that removes every
 * listener.
 *
 * @param {InputTargets} targets
 * @returns {() => void}
 */
export function attachInput({ state, effects, audio, keyboard, startBtn, againBtn }) {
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
		const midi = keyMidi(ke);
		if (midi === null) return;
		if (held.has(midi)) return;
		held.add(midi);
		effects.keyDown(midi, true);
		pressNote(state, midi, effects, audio);
	};
	/** @param {Event} e */
	const onKeyUp = (e) => {
		const ke = /** @type {KeyboardEvent} */ (e);
		const midi = keyMidi(ke);
		if (midi === null) return;
		held.delete(midi);
		effects.keyDown(midi, false);
	};
	on(window, 'keydown', onKeyDown);
	on(window, 'keyup', onKeyUp);

	/** @param {Event} e */
	const onStart = (e) => {
		e.preventDefault();
		e.stopPropagation();
		audio.ensure();
		startGame(state, effects);
	};
	if (startBtn) {
		on(startBtn, 'click', onStart);
		on(startBtn, 'touchstart', onStart, { passive: false });
	}
	if (againBtn) {
		on(againBtn, 'click', onStart);
		on(againBtn, 'touchstart', onStart, { passive: false });
	}

	return () => {
		for (const cleanup of cleanups) cleanup();
	};
}

/**
 * Map a keyboard event to a MIDI note via KEYMAP, or null if it's not a piano
 * key. Ignored when a modifier is held so browser shortcuts still work.
 *
 * @param {KeyboardEvent} e
 * @returns {number | null}
 */
function keyMidi(e) {
	if (e.ctrlKey || e.metaKey || e.altKey) return null;
	const midi = KEYMAP[e.key.toLowerCase()];
	return midi === undefined ? null : midi;
}
