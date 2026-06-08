/**
 * Central game state: every typedef, the state factory, and the two reset paths
 * (`resetGame` / `startGame`). The `State` object is a plain data bag threaded
 * as the first argument through every subsystem — there is no module-level
 * mutable game state anywhere. DOM/localStorage side effects are kept out: the
 * reset paths take an `Effects` object (see ui.js) for the few UI pokes they
 * need. Time is tracked as `state.clock` (seconds, advanced by the loop's `dt`)
 * rather than read from `performance.now()`, so the whole simulation is
 * deterministic and unit-testable.
 */

import { BRONTY, LEAD_IN, MODE, PHASE, TAIL, TRAVEL_SEC } from './constants.js';
import { buildSequence, getLevel, keyAccidentals, LEVELS, secondsPerBeat } from './levels.js';
import { keyLetterMap, keySigMarks } from './pitch.js';
import { computeLayout, yForDia } from './view.js';

/** @typedef {import('./ui.js').Effects} Effects */
/** @typedef {import('./view.js').Layout} Layout */
/** @typedef {import('./view.js').Clef} Clef */
/** @typedef {'turn' | 'time'} Mode */
/** @typedef {0 | 1 | 2 | 3 | 4} Phase */
/** @typedef {'pending' | 'hit' | 'missed'} LeafState */

/**
 * Screen dimensions in CSS pixels, mutated in place by the resize handler so the
 * same reference stays threaded through update + draw.
 *
 * @typedef {object} View
 * @property {number} w
 * @property {number} h
 * @property {number} dpr Device pixel ratio, capped at 2.
 */

/**
 * A scrolling leaf carrying one note. `tAtLine` is the clock time it should sit
 * on the hit line; its X is derived from that and the current clock (see
 * scoring.leafX), so renderer and scorer never disagree.
 *
 * @typedef {object} Leaf
 * @property {string} name Note name, e.g. "E4".
 * @property {number} midi
 * @property {number} index Position in the sequence (drives turn-mode placement).
 * @property {number} dia Diatonic staff position (shared with Bronty's neck height).
 * @property {string} letter Base note letter (A–G) for the eat popup.
 * @property {'' | '#' | 'b'} acc The note's own accidental (drives the on-staff ♯/♭ symbol).
 * @property {number} beat Start beat in the song.
 * @property {number} durationBeats Note length in beats — scales the leaf size (rhythm).
 * @property {number} tAtLine Clock time (s) the leaf reaches the hit line.
 * @property {LeafState} state
 * @property {number} eatT Clock time it was eaten (for the fly-into-mouth animation).
 * @property {number} missT Clock time it was missed (for the drift-away fade).
 * @property {boolean} perfect Whether the eat was a perfect-timed snap.
 */

/**
 * Bronty's animated head/neck. `mode` is `rest` (head hovering at the clef
 * landmark) or `chomp` (lunging to the hit line). All times are in clock seconds.
 *
 * @typedef {object} Bronty
 * @property {number} x Current head X (eased toward `tx`).
 * @property {number} y Current head Y (eased toward `ty`).
 * @property {number} tx Target head X.
 * @property {number} ty Target head Y.
 * @property {number} mouth Mouth-open amount, 0..1.
 * @property {'rest' | 'chomp'} mode
 * @property {number} chompUntil Clock time the current chomp ends.
 * @property {number} sadUntil Clock time the sad face clears.
 * @property {boolean} perfect Whether the in-progress chomp was a perfect snap.
 * @property {number} tuck Eased 0..1 — body tucked below the screen when not playing.
 */

/**
 * A floating note-letter popup near the hit line (the always-on letter readout,
 * spec §11). Position is derived from `dia` at draw time so it tracks the layout.
 *
 * @typedef {object} Popup
 * @property {string} letter
 * @property {number} dia
 * @property {number} born Clock time it appeared.
 */

/**
 * A practice-mode staff marker: a notehead drawn at the hit line at a pressed
 * note's height (spec §8 "show staff position"), fading over time.
 *
 * @typedef {object} Mark
 * @property {number} dia
 * @property {number} born Clock time it appeared.
 */

/**
 * @typedef {object} State
 * @property {View} view
 * @property {Layout} layout Recomputed on resize; shared by update + draw.
 * @property {Phase} phase
 * @property {number} levelId
 * @property {Mode} mode Play mode: 'turn' (hunt-and-peck) or 'time' (timed beat).
 * @property {Clef} clef Active clef (drives layout, keyboard, and landmarks).
 * @property {string} key Active key-signature name ('' = none); drives the on-staff signature.
 * @property {number} keyCount Number of accidentals in the key signature (reserves staff room).
 * @property {import('./pitch.js').KeySigMark[]} keyMarks Key-signature symbols to draw after the clef.
 * @property {Record<string, '#' | 'b'>} keyLetters Letter → accidental implied by the key.
 * @property {number} travelSec Active per-level scroll speed (seconds to cross).
 * @property {number} clock Seconds since the current song started.
 * @property {number} currentIndex Turn mode — index of the note awaiting a press.
 * @property {number} turnScroll Turn mode — eased scroll position (leaf indices).
 * @property {number} turnHoldUntil Turn mode — freeze the queue until this clock time (while Bronty chomps).
 * @property {number} turnEndAt Turn mode — clock time to show results, once all eaten.
 * @property {boolean} currentSpoiled Turn mode — the current note has had a wrong press (won't score).
 * @property {number} score +1 per correct note, cumulative, never decreases (spec §5).
 * @property {number} streak Consecutive correct notes; drives Bronty's happiness.
 * @property {number} bestStreak Highest streak reached this run.
 * @property {Leaf[]} leaves
 * @property {Bronty} bronty
 * @property {Popup[]} popups
 * @property {Mark[]} marks Practice-mode staff noteheads.
 * @property {boolean} showStaff Free-play — always light up pressed notes on the staff.
 * @property {boolean} paused Test/e2e hook — freezes simulation while draw continues.
 * @property {() => number} rng Hookable RNG (default Math.random) for deterministic tests.
 */

/**
 * Build a fresh state with empty collections and a zeroed view/layout. The view
 * and layout must be populated by the resize handler, and `resetGame` called,
 * before the first frame. See main.js for the boot order.
 *
 * @returns {State}
 */
export function createInitialState() {
	return {
		view: { w: 0, h: 0, dpr: 1 },
		layout: computeLayout({ w: 0, h: 0, dpr: 1 }, 'treble'),
		phase: PHASE.MENU,
		levelId: 1,
		mode: MODE.TURN,
		clef: 'treble',
		key: '',
		keyCount: 0,
		keyMarks: [],
		keyLetters: {},
		travelSec: TRAVEL_SEC,
		clock: 0,
		currentIndex: 0,
		turnScroll: 0,
		turnHoldUntil: 0,
		turnEndAt: 0,
		currentSpoiled: false,
		score: 0,
		streak: 0,
		bestStreak: 0,
		leaves: [],
		bronty: {
			x: 0,
			y: 0,
			tx: 0,
			ty: 0,
			mouth: 0,
			mode: 'rest',
			chompUntil: 0,
			sadUntil: 0,
			perfect: false,
			tuck: 1,
		},
		popups: [],
		marks: [],
		showStaff: true,
		paused: false,
		rng: Math.random,
	};
}

/**
 * Reset the world to a fresh run of `levelId` laid out for the current screen:
 * recompute the layout, build the leaf sequence from the level's tune (spacing
 * the leaves one beat apart after a silent lead-in), and park Bronty at rest on
 * the clef landmark. The only UI pokes are zeroing the score/streak readouts.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {number} [levelId]
 */
export function resetGame(state, effects, levelId = state.levelId) {
	state.levelId = levelId;
	const level = getLevel(levelId);
	state.clef = level.clef;
	const accidentals = keyAccidentals(level.key);
	state.key = level.key ?? '';
	state.keyCount = accidentals.length;
	state.keyMarks = keySigMarks(accidentals, level.clef);
	state.keyLetters = keyLetterMap(accidentals);
	state.travelSec = level.travelSec;
	state.layout = computeLayout(state.view, level.clef, state.keyCount);
	const spb = secondsPerBeat(level);

	state.clock = 0;
	state.score = 0;
	state.streak = 0;
	state.bestStreak = 0;
	state.popups = [];

	// One leaf per note, its start beat (cumulative, honoring durations) mapped to
	// a crossing time after the silent lead-in.
	state.leaves = buildSequence(level, state.rng).map((note, index) => ({
		name: note.name,
		midi: note.midi,
		index,
		dia: note.dia,
		letter: note.letter,
		acc: note.acc,
		beat: note.beat,
		durationBeats: note.durationBeats,
		tAtLine: LEAD_IN + note.beat * spb,
		state: /** @type {LeafState} */ ('pending'),
		eatT: 0,
		missT: 0,
		perfect: false,
	}));

	// Turn-mode cursor: first note starts just off-screen-right and slides to the
	// line; nothing is timed.
	state.currentIndex = 0;
	state.turnScroll = -1;
	state.turnHoldUntil = 0;
	state.turnEndAt = 0;
	state.currentSpoiled = false;

	// Rebuild the keyboard for this clef (highlights only the landmark anchors).
	effects.setupKeyboard(level.clef);

	// Bronty starts resting at the clef landmark (treble: G line; bass: F line).
	// `bronty.x/y` is the mouth point, so it sits at the landmark plus the mouth
	// offset (the head is drawn back-left of it).
	const restY = yForDia(state.layout, state.layout.landmarkDia);
	const mouthX = state.layout.restHeadX + BRONTY.mouthDx;
	const mouthY = restY + BRONTY.mouthDy;
	Object.assign(state.bronty, {
		x: mouthX,
		y: mouthY,
		tx: mouthX,
		ty: mouthY,
		mouth: 0,
		mode: 'rest',
		chompUntil: 0,
		sadUntil: 0,
		perfect: false,
		tuck: 1,
	});

	effects.setScore(0);
	effects.setStreak(0);
}

/**
 * Last leaf's crossing time plus the trailing tail — the clock value past which
 * the song is over. Pure helper shared by update.js and tests.
 *
 * @param {State} state
 * @returns {number}
 */
export function songEndTime(state) {
	let last = 0;
	for (const leaf of state.leaves) last = Math.max(last, leaf.tAtLine);
	return last + TAIL;
}

/**
 * Begin a live run: reset the world, hide the overlays, and flip to PLAY.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {number} [levelId]
 */
export function startGame(state, effects, levelId = state.levelId) {
	resetGame(state, effects, levelId);
	state.phase = PHASE.PLAY;
	effects.hideOverlays();
	effects.setBackVisible(true);
	effects.setHudVisible(true);
}

/**
 * Show the level picker: flip to SELECT and render the level grid. Every level
 * is open. Used from the title screen and the results screen.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function goToLevelSelect(state, effects) {
	state.phase = PHASE.SELECT;
	effects.setBackVisible(false);
	effects.setHudVisible(false);
	effects.showLevelSelect(LEVELS);
	effects.setModeUI(state.mode);
}

/**
 * Set the play mode (turn ↔ time) and persist it. Reflected in the picker's
 * mode toggle; takes effect on the next level start.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {Mode} mode
 */
export function setMode(state, effects, mode) {
	state.mode = mode;
	effects.writeMode(mode);
	effects.setModeUI(mode);
}

/**
 * Enter the free-play playground (spec §8): treble board, every key active, no
 * leaves and no scoring. Pressing keys plays pitches and — when `showStaff` is
 * on — lights up where each note sits on the staff. Bronty stays tucked away.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function goToPractice(state, effects) {
	state.phase = PHASE.PRACTICE;
	state.clef = 'treble';
	state.key = '';
	state.keyCount = 0;
	state.keyMarks = [];
	state.keyLetters = {};
	state.travelSec = TRAVEL_SEC;
	state.layout = computeLayout(state.view, 'treble');
	state.clock = 0;
	state.leaves = [];
	state.popups = [];
	state.marks = [];
	state.bronty.tuck = 1;
	effects.setBackVisible(false);
	effects.setHudVisible(false);
	effects.setupKeyboard('treble');
	effects.setPracticeClefUI('treble');
	effects.showPractice();
}

/**
 * Switch the free-play clef (treble ↔ bass): re-anchor the layout + keyboard and
 * clear any lingering staff markers.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {Clef} clef
 */
export function setPracticeClef(state, effects, clef) {
	state.clef = clef;
	state.layout = computeLayout(state.view, clef);
	state.marks = [];
	state.popups = [];
	effects.setupKeyboard(clef);
	effects.setPracticeClefUI(clef);
}
