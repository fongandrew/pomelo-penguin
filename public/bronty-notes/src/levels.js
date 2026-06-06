/**
 * Level data and the sequence builder. A level is the four-knob tuple from spec
 * §6 — `(clef, note set, scroll speed, rhythm)` — plus presentation toggles and
 * a note sequence. Sequences are stored as data (spec §7) so new tunes are easy
 * to add; v1 ships one authored treble level (the prototype's micro-melody).
 */

import { nameToMidi } from './pitch.js';

/**
 * @typedef {object} Level
 * @property {number} id Stable identifier, also used as the best-streak storage suffix.
 * @property {string} name Short kid-facing title.
 * @property {'treble' | 'bass'} clef
 * @property {string[]} noteSet Note names highlighted on the keyboard for this level.
 * @property {number} bpm Tempo — sets the spacing between successive leaves.
 * @property {boolean} showNoteNames Whether early-level letters appear inside the leaves.
 * @property {string[]} sequence Authored note names, in play order.
 */

/**
 * The level list. Index 0 is the milestone-1 starter song. More levels (the
 * spec's progression table) slot in here later; everything downstream reads a
 * level by id, never by hard-coded note data.
 *
 * @type {Level[]}
 */
export const LEVELS = [
	{
		id: 1,
		name: 'Hot Cross Buns',
		clef: 'treble',
		noteSet: ['C4', 'D4', 'E4'],
		bpm: 50,
		showNoteNames: true,
		// Three landmark-ish notes, lots of repetition — the gentlest start.
		sequence: [
			'E4',
			'D4',
			'C4',
			'E4',
			'D4',
			'C4',
			'C4',
			'C4',
			'C4',
			'C4',
			'D4',
			'D4',
			'D4',
			'D4',
			'E4',
			'D4',
			'C4',
		],
	},
	{
		id: 2,
		name: "Mary's Lamb",
		clef: 'treble',
		noteSet: ['C4', 'D4', 'E4', 'G4'],
		bpm: 55,
		showNoteNames: true,
		// A gentle micro-melody confined to C4–G4.
		sequence: [
			'E4',
			'D4',
			'C4',
			'D4',
			'E4',
			'E4',
			'E4',
			'D4',
			'D4',
			'D4',
			'E4',
			'G4',
			'G4',
			'E4',
			'D4',
			'C4',
		],
	},
	{
		id: 3,
		name: 'Twinkle, Twinkle',
		clef: 'treble',
		noteSet: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4'],
		bpm: 60,
		showNoteNames: true,
		// Adds F4 and A4 — the staff fills out toward Treble G and beyond.
		sequence: [
			'C4',
			'C4',
			'G4',
			'G4',
			'A4',
			'A4',
			'G4',
			'F4',
			'F4',
			'E4',
			'E4',
			'D4',
			'D4',
			'C4',
		],
	},
	{
		id: 4,
		name: 'Ode to Joy',
		clef: 'treble',
		noteSet: ['C4', 'D4', 'E4', 'F4', 'G4'],
		bpm: 72,
		showNoteNames: false,
		// Faster, letters off — the player reads the staff on their own now.
		sequence: [
			'E4',
			'E4',
			'F4',
			'G4',
			'G4',
			'F4',
			'E4',
			'D4',
			'C4',
			'C4',
			'D4',
			'E4',
			'E4',
			'D4',
			'D4',
			'E4',
			'E4',
			'F4',
			'G4',
			'G4',
			'F4',
			'E4',
			'D4',
			'C4',
			'C4',
			'D4',
			'E4',
			'D4',
			'C4',
			'C4',
		],
	},
];

/**
 * Look up a level by id. Throws on an unknown id so a bad call site fails loudly.
 *
 * @param {number} id
 * @returns {Level}
 */
export function getLevel(id) {
	const level = LEVELS.find((l) => l.id === id);
	if (!level) throw new Error(`unknown level id: ${id}`);
	return level;
}

/**
 * The id of the level after `id` in `LEVELS` order, or null if it's the last.
 * Used by the unlock progression (clearing a level unlocks the next).
 *
 * @param {number} id
 * @returns {number | null}
 */
export function nextLevelId(id) {
	const i = LEVELS.findIndex((l) => l.id === id);
	if (i === -1) return null;
	const next = LEVELS[i + 1];
	return next ? next.id : null;
}

/**
 * Seconds per beat — the spacing between successive leaves crossing the line.
 *
 * @param {Level} level
 * @returns {number}
 */
export function secondsPerBeat(level) {
	return 60 / level.bpm;
}

/**
 * @typedef {object} SeqNote
 * @property {string} name Note name (e.g. "E4").
 * @property {number} midi
 * @property {number} beat Beat index within the song (0-based).
 */

/**
 * Resolve a level's authored sequence into `{ name, midi, beat }` entries. Kept
 * separate from leaf construction (state.js) so it's pure and unit-testable.
 *
 * @param {Level} level
 * @returns {SeqNote[]}
 */
export function buildSequence(level) {
	return level.sequence.map((name, beat) => ({ name, midi: nameToMidi(name), beat }));
}
