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

import { LEAD_IN, PHASE, TAIL } from './constants.js';
import { buildSequence, getLevel, LEVELS, secondsPerBeat } from './levels.js';
import { diatonic, MIDI_INFO } from './pitch.js';
import { computeLayout, yForDia } from './view.js';

/** @typedef {import('./ui.js').Effects} Effects */
/** @typedef {import('./view.js').Layout} Layout */
/** @typedef {0 | 1 | 2 | 3} Phase */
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
 * @property {number} dia Diatonic staff position (shared with Bronty's neck height).
 * @property {string} letter Note letter for the in-leaf label and eat popup.
 * @property {number} beat Beat index in the song.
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
 * @typedef {object} State
 * @property {View} view
 * @property {Layout} layout Recomputed on resize; shared by update + draw.
 * @property {Phase} phase
 * @property {number} levelId
 * @property {number} clock Seconds since the current song started.
 * @property {number} score +1 per correct note, cumulative, never decreases (spec §5).
 * @property {number} streak Consecutive correct notes; drives Bronty's happiness.
 * @property {number} bestStreak Highest streak reached this run.
 * @property {Leaf[]} leaves
 * @property {Bronty} bronty
 * @property {Popup[]} popups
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
		layout: { hitX: 0, centerY: 0, lineGap: 0, half: 0, leafRx: 0 },
		phase: PHASE.MENU,
		levelId: 1,
		clock: 0,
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
	state.layout = computeLayout(state.view);
	const level = getLevel(levelId);
	const spb = secondsPerBeat(level);

	state.clock = 0;
	state.score = 0;
	state.streak = 0;
	state.bestStreak = 0;
	state.popups = [];

	// One leaf per note, spaced a beat apart, after a silent lead-in. LEAD_IN is
	// folded into tAtLine via the levels module's beat spacing + a fixed offset.
	state.leaves = buildSequence(level).map((note) => {
		const info = MIDI_INFO[note.midi];
		const dia = info ? info.dia : diatonic('B', 4);
		const letter = info ? info.letter : '?';
		return {
			name: note.name,
			midi: note.midi,
			dia,
			letter,
			beat: note.beat,
			tAtLine: LEAD_IN + note.beat * spb,
			state: /** @type {LeafState} */ ('pending'),
			eatT: 0,
			missT: 0,
			perfect: false,
		};
	});

	// Bronty starts resting at the treble landmark (the G line).
	const restY = yForDia(state.layout, diatonic('G', 4));
	Object.assign(state.bronty, {
		x: 58,
		y: restY,
		tx: 58,
		ty: restY,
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
}

/**
 * Show the level picker: flip to SELECT and render the level grid with the
 * current unlock state. Used from the title screen and the results screen.
 *
 * @param {State} state
 * @param {Effects} effects
 */
export function goToLevelSelect(state, effects) {
	state.phase = PHASE.SELECT;
	effects.showLevelSelect(LEVELS, effects.readUnlocked());
}
