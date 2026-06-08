/**
 * Level data + the sequence builder. A level is the four-knob tuple from spec
 * §6 — `(clef, note set, scroll speed, rhythm)` — plus a note sequence stored as
 * data (spec §7) so new tunes are easy to add. A sequence is either authored
 * (an array of note names or `{ pitch, dur }` entries) or `'auto'`, in which
 * case `buildSequence` generates a constrained-random micro-melody biased toward
 * the clef's landmark notes with capped leaps. The progression walks treble →
 * bass, landmarks → full range, slow → fast, and uniform → mixed rhythm.
 */

import { nameToMidi, parseName } from './pitch.js';

/**
 * A sequence entry: a bare note name (a quarter note) or an explicit
 * `{ pitch, dur }` where `dur` is the length in beats.
 *
 * @typedef {string | { pitch: string, dur: number }} SeqEntry
 */

/**
 * @typedef {object} Level
 * @property {number} id Stable identifier, also used as the best-streak storage suffix.
 * @property {string} name Short kid-facing title.
 * @property {'treble' | 'bass'} clef
 * @property {string[]} noteSet Highlighted keys + the pool `'auto'` draws from.
 * @property {number} bpm Tempo — scales the beat→seconds spacing between leaves.
 * @property {number} travelSec Seconds a leaf takes to cross the screen (lower = faster).
 * @property {'uniform' | 'mixed'} [rhythm] Rhythm complexity for `'auto'` generation.
 * @property {number} [length] Note count for `'auto'` sequences.
 * @property {string} [key] Key-signature name (see `KEYS`), e.g. `'G'`, `'F'`, `'D'`, `'Dm'`. Omitted = C major / no accidentals.
 * @property {'auto' | SeqEntry[]} sequence
 */

/**
 * Key signatures by name → their accidentals in canonical order. A song names a
 * key (e.g. `'G'`) and the staff draws those accidentals once after the clef;
 * notes whose accidental the key implies skip their own symbol, and a note that
 * contradicts the key shows a natural. Minor keys reuse their relative-major
 * signature (`'Em'` = `'G'`, `'Dm'` = `'F'`).
 *
 * @type {Record<string, string[]>}
 */
export const KEYS = {
	C: [],
	G: ['F#'],
	D: ['F#', 'C#'],
	A: ['F#', 'C#', 'G#'],
	F: ['Bb'],
	Bb: ['Bb', 'Eb'],
	Em: ['F#'],
	Dm: ['Bb'],
};

/**
 * The accidentals for a level's key, or `[]` when it has no key signature.
 *
 * @param {string | undefined} key
 * @returns {string[]}
 */
export function keyAccidentals(key) {
	return key ? (KEYS[key] ?? []) : [];
}

/**
 * Landmark notes per clef — the anchors the random generator biases toward
 * (spec §6) and the notes drawn gold on both the staff and the keyboard (§11).
 *
 * @type {Record<'treble' | 'bass', string[]>}
 */
export const LANDMARKS = {
	treble: ['C4', 'G4'],
	bass: ['C4', 'F3'],
};

/**
 * The level progression. Everything downstream reads a level by id, never by
 * hard-coded note data.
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
		travelSec: 6.5,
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
		travelSec: 6.5,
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
		travelSec: 5.6,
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
		bpm: 66,
		travelSec: 5.2,
		rhythm: 'mixed',
		// Mixed durations: dotted-quarter + eighth figures and half-note phrase ends.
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
			{ pitch: 'E4', dur: 1.5 },
			{ pitch: 'D4', dur: 0.5 },
			{ pitch: 'D4', dur: 2 },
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
			{ pitch: 'D4', dur: 1.5 },
			{ pitch: 'C4', dur: 0.5 },
			{ pitch: 'C4', dur: 2 },
		],
	},
	{
		id: 5,
		name: 'Treble Scramble',
		clef: 'treble',
		noteSet: [
			'C4',
			'D4',
			'E4',
			'F4',
			'G4',
			'A4',
			'B4',
			'C5',
			'D5',
			'E5',
			'F5',
			'G5',
			'A5',
			'B5',
			'C6',
		],
		bpm: 80,
		travelSec: 4.2,
		rhythm: 'mixed',
		length: 20,
		// Full treble range, fast, mixed rhythm — endless practice, freshly generated.
		sequence: 'auto',
	},
	{
		id: 6,
		name: 'Bass Hello',
		clef: 'bass',
		noteSet: ['F3', 'G3', 'A3', 'B3', 'C4'],
		bpm: 52,
		travelSec: 6.5,
		// First bass song, anchored on the F line and Middle C.
		sequence: ['C4', 'B3', 'A3', 'G3', 'F3', 'F3', 'G3', 'A3', 'B3', 'C4', 'C4', 'A3', 'F3'],
	},
	{
		id: 7,
		name: 'Bass Steps',
		clef: 'bass',
		noteSet: ['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4'],
		bpm: 58,
		travelSec: 5.6,
		// Walks the whole octave below Middle C, stepwise.
		sequence: [
			'C4',
			'B3',
			'A3',
			'G3',
			'F3',
			'E3',
			'D3',
			'C3',
			'D3',
			'E3',
			'F3',
			'G3',
			'A3',
			'B3',
			'C4',
		],
	},
	{
		id: 8,
		name: 'Deep Bass',
		clef: 'bass',
		noteSet: [
			'C2',
			'D2',
			'E2',
			'F2',
			'G2',
			'A2',
			'B2',
			'C3',
			'D3',
			'E3',
			'F3',
			'G3',
			'A3',
			'B3',
			'C4',
		],
		bpm: 84,
		travelSec: 4.2,
		rhythm: 'mixed',
		length: 22,
		// Full bass range, fast, mixed — the toughest, generated fresh each run.
		sequence: 'auto',
	},
	// Extreme-range challenge tier: ledger-line reading at the very edges of what
	// the game covers (two octaves either side of Middle C). Two camp at the
	// extremes (high treble / low bass), two sweep a clef's full two octaves.
	{
		id: 9,
		name: 'Sky High',
		clef: 'treble',
		noteSet: ['E5', 'F5', 'G5', 'A5', 'B5', 'C6'],
		bpm: 78,
		travelSec: 4.4,
		// Camps above the treble staff — G5 up to high C6 is all ledger lines.
		sequence: [
			'C6',
			'B5',
			'C6',
			'A5',
			'B5',
			'G5',
			'A5',
			'F5',
			'G5',
			'A5',
			'B5',
			'C6',
			'B5',
			'A5',
			'G5',
			'F5',
			'E5',
			'G5',
			{ pitch: 'C6', dur: 2 },
		],
	},
	{
		id: 10,
		name: 'Cloud Climb',
		clef: 'treble',
		noteSet: [
			'C4',
			'D4',
			'E4',
			'F4',
			'G4',
			'A4',
			'B4',
			'C5',
			'D5',
			'E5',
			'F5',
			'G5',
			'A5',
			'B5',
			'C6',
		],
		bpm: 84,
		travelSec: 4.0,
		// Full treble sweep: arpeggiate Middle C up to high C6, then step back down.
		sequence: [
			'C4',
			'E4',
			'G4',
			'C5',
			'E5',
			'G5',
			'C6',
			'B5',
			'A5',
			'G5',
			'F5',
			'E5',
			'D5',
			'C5',
			'B4',
			'A4',
			'G4',
			'F4',
			'E4',
			'D4',
			{ pitch: 'C4', dur: 2 },
		],
	},
	{
		id: 11,
		name: 'Deep Dive',
		clef: 'bass',
		noteSet: ['C2', 'D2', 'E2', 'F2', 'G2', 'A2', 'B2'],
		bpm: 78,
		travelSec: 4.4,
		// Camps below the bass staff — F2 down to low C2 is all ledger lines.
		sequence: [
			'G2',
			'F2',
			'E2',
			'D2',
			'C2',
			'D2',
			'E2',
			'F2',
			'G2',
			'A2',
			'G2',
			'F2',
			'E2',
			'D2',
			'C2',
			'D2',
			'E2',
			'F2',
			'G2',
			{ pitch: 'C2', dur: 2 },
		],
	},
	{
		id: 12,
		name: 'Cave Crawl',
		clef: 'bass',
		noteSet: [
			'C2',
			'D2',
			'E2',
			'F2',
			'G2',
			'A2',
			'B2',
			'C3',
			'D3',
			'E3',
			'F3',
			'G3',
			'A3',
			'B3',
			'C4',
		],
		bpm: 84,
		travelSec: 4.0,
		// Full bass sweep: arpeggiate Middle C down to low C2, then step back up.
		sequence: [
			'C4',
			'A3',
			'F3',
			'C3',
			'A2',
			'F2',
			'C2',
			'D2',
			'E2',
			'F2',
			'G2',
			'A2',
			'B2',
			'C3',
			'D3',
			'E3',
			'F3',
			'G3',
			'A3',
			'B3',
			{ pitch: 'C4', dur: 2 },
		],
	},
	// Sharps & flats tier: real tunes that introduce accidentals, interleaved
	// treble→bass at each difficulty step. Per-note accidentals first (Für Elise /
	// Smoke on the Water), then key signatures (sharp, flat, two-sharp), then a
	// minor key (Greensleeves / Mountain King). Every bass tune sits in the bass
	// window (C2–C4) so its accidentals read on the bass staff.
	{
		id: 13,
		name: 'Für Elise',
		clef: 'treble',
		noteSet: ['C4', 'E4', 'G#4', 'A4', 'B4', 'C5', 'D5', 'D#5', 'E5'],
		bpm: 69,
		travelSec: 4.8,
		// Beethoven's opening — D♯ and G♯ as per-note sharps (no key signature).
		sequence: [
			'E5',
			'D#5',
			'E5',
			'D#5',
			'E5',
			'B4',
			'D5',
			'C5',
			{ pitch: 'A4', dur: 2 },
			'C4',
			'E4',
			'A4',
			{ pitch: 'B4', dur: 2 },
			'E4',
			'G#4',
			'B4',
			{ pitch: 'C5', dur: 2 },
			'E4',
			'E5',
			'D#5',
			'E5',
			'D#5',
			'E5',
			'B4',
			'D5',
			'C5',
			{ pitch: 'A4', dur: 2 },
		],
	},
	{
		id: 14,
		name: 'Smoke on the Water',
		clef: 'bass',
		noteSet: ['G2', 'Bb2', 'C3', 'Db3'],
		bpm: 58,
		travelSec: 5.0,
		// The iconic low riff — blue notes (B♭ and D♭) as per-note accidentals, no
		// key signature. A bass clef's answer to Für Elise.
		sequence: [
			'G2',
			'Bb2',
			'C3',
			'G2',
			'Bb2',
			'Db3',
			'C3',
			'G2',
			'Bb2',
			'C3',
			'Bb2',
			'G2',
			'G2',
			'Bb2',
			'C3',
			'G2',
			'Bb2',
			'Db3',
			'C3',
			'G2',
			'Bb2',
			'C3',
			'Bb2',
			{ pitch: 'G2', dur: 2 },
		],
	},
	{
		id: 15,
		name: 'Happy Birthday',
		clef: 'treble',
		key: 'G',
		noteSet: ['D4', 'E4', 'F#4', 'G4', 'A4', 'B4', 'C5', 'D5'],
		bpm: 60,
		travelSec: 5.4,
		// In G major: every F is F♯, read off the one-sharp key signature.
		sequence: [
			'D4',
			'D4',
			'E4',
			'D4',
			'G4',
			{ pitch: 'F#4', dur: 2 },
			'D4',
			'D4',
			'E4',
			'D4',
			'A4',
			{ pitch: 'G4', dur: 2 },
			'D4',
			'D4',
			'D5',
			'B4',
			'G4',
			'F#4',
			{ pitch: 'E4', dur: 2 },
			'C5',
			'C5',
			'B4',
			'G4',
			'A4',
			{ pitch: 'G4', dur: 2 },
		],
	},
	{
		id: 16,
		name: "My Country 'Tis of Thee",
		clef: 'bass',
		key: 'G',
		noteSet: ['F#3', 'G3', 'A3', 'B3', 'C4'],
		bpm: 58,
		travelSec: 5.4,
		// In G major: every F is F♯, read off the one-sharp key signature — the bass
		// counterpart to Happy Birthday. (Also "God Save the King".)
		sequence: [
			'G3',
			'G3',
			'A3',
			'F#3',
			'G3',
			'A3',
			'B3',
			'B3',
			'C4',
			'B3',
			'A3',
			'G3',
			'A3',
			'G3',
			'F#3',
			{ pitch: 'G3', dur: 2 },
		],
	},
	{
		id: 17,
		name: 'Twinkle in F',
		clef: 'treble',
		key: 'F',
		noteSet: ['F4', 'G4', 'A4', 'Bb4', 'C5', 'D5'],
		bpm: 60,
		travelSec: 5.4,
		// In F major: every B is B♭, read off the one-flat key signature.
		sequence: [
			'F4',
			'F4',
			'C5',
			'C5',
			'D5',
			'D5',
			{ pitch: 'C5', dur: 2 },
			'Bb4',
			'Bb4',
			'A4',
			'A4',
			'G4',
			'G4',
			{ pitch: 'F4', dur: 2 },
			'C5',
			'C5',
			'Bb4',
			'Bb4',
			'A4',
			'A4',
			{ pitch: 'G4', dur: 2 },
			'C5',
			'C5',
			'Bb4',
			'Bb4',
			'A4',
			'A4',
			{ pitch: 'G4', dur: 2 },
			'F4',
			'F4',
			'C5',
			'C5',
			'D5',
			'D5',
			{ pitch: 'C5', dur: 2 },
			'Bb4',
			'Bb4',
			'A4',
			'A4',
			'G4',
			'G4',
			{ pitch: 'F4', dur: 2 },
		],
	},
	{
		id: 18,
		name: 'Frère Jacques',
		clef: 'bass',
		key: 'F',
		noteSet: ['C2', 'F2', 'G2', 'A2', 'Bb2', 'C3', 'D3'],
		bpm: 60,
		travelSec: 5.4,
		// In F major: every B is B♭, read off the one-flat key signature — the bass
		// counterpart to Twinkle in F. Sits low, around the F line.
		sequence: [
			'F2',
			'G2',
			'A2',
			'F2',
			'F2',
			'G2',
			'A2',
			'F2',
			'A2',
			'Bb2',
			'C3',
			'A2',
			'Bb2',
			'C3',
			'C3',
			'D3',
			'C3',
			'Bb2',
			'A2',
			'F2',
			'C3',
			'D3',
			'C3',
			'Bb2',
			'A2',
			'F2',
			'F2',
			'C2',
			'F2',
			'F2',
			'C2',
			{ pitch: 'F2', dur: 2 },
		],
	},
	{
		id: 19,
		name: 'Joy to the World',
		clef: 'treble',
		key: 'D',
		noteSet: ['D4', 'E4', 'F#4', 'G4', 'A4', 'B4', 'C#5', 'D5'],
		bpm: 66,
		travelSec: 5.0,
		// In D major: F♯ and C♯ both come from the two-sharp key signature. The
		// opening is the full descending D-major scale.
		sequence: [
			'D5',
			'C#5',
			'B4',
			'A4',
			'G4',
			'F#4',
			'E4',
			{ pitch: 'D4', dur: 2 },
			'A4',
			'B4',
			'B4',
			'C#5',
			'C#5',
			{ pitch: 'D5', dur: 2 },
			'F#4',
			'F#4',
			'F#4',
			'F#4',
			'G4',
			'A4',
			'F#4',
			'E4',
			'E4',
			'E4',
			'F#4',
			'G4',
			'E4',
			'D5',
			'D5',
			'B4',
			'A4',
			'G4',
			'F#4',
			'E4',
			{ pitch: 'D4', dur: 2 },
		],
	},
	{
		id: 20,
		name: 'Silent Night',
		clef: 'bass',
		key: 'D',
		noteSet: ['F#2', 'A2', 'B2', 'C#3', 'D3', 'E3', 'G3'],
		bpm: 56,
		travelSec: 5.2,
		// In D major: F♯ and C♯ both come from the two-sharp key signature — the bass
		// counterpart to Joy to the World, a full octave below middle C.
		sequence: [
			'A2',
			'B2',
			'A2',
			{ pitch: 'F#2', dur: 2 },
			'A2',
			'B2',
			'A2',
			{ pitch: 'F#2', dur: 2 },
			'E3',
			'E3',
			{ pitch: 'C#3', dur: 2 },
			'D3',
			'D3',
			{ pitch: 'A2', dur: 2 },
			'B2',
			'B2',
			'D3',
			'C#3',
			'B2',
			'A2',
			'B2',
			'A2',
			{ pitch: 'F#2', dur: 2 },
			'E3',
			'E3',
			'G3',
			'E3',
			{ pitch: 'C#3', dur: 2 },
			'D3',
			'D3',
			'F#3',
			'D3',
			{ pitch: 'A2', dur: 2 },
			'B2',
			'B2',
			'D3',
			'C#3',
			'B2',
			'A2',
			{ pitch: 'D3', dur: 2 },
		],
	},
	{
		id: 21,
		name: 'Greensleeves',
		clef: 'treble',
		key: 'Dm',
		noteSet: ['A4', 'B4', 'C#5', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'Bb5', 'B5', 'C6'],
		bpm: 60,
		travelSec: 5.0,
		// D minor (one flat, B♭). The raised leading tone is C♯ (a sharp), and the
		// Dorian sixth is B♮ — a natural that cancels the key's B♭. Reads both.
		sequence: [
			'D5',
			'F5',
			'G5',
			'A5',
			'Bb5',
			'A5',
			'G5',
			'E5',
			{ pitch: 'C5', dur: 2 },
			'D5',
			'E5',
			'F5',
			'D5',
			'D5',
			'C#5',
			'D5',
			'E5',
			'C#5',
			{ pitch: 'A4', dur: 2 },
			'D5',
			'F5',
			'G5',
			'A5',
			'Bb5',
			'A5',
			'G5',
			'E5',
			{ pitch: 'C5', dur: 2 },
			'D5',
			'E5',
			'F5',
			'E5',
			'D5',
			'C#5',
			'B4',
			'C#5',
			{ pitch: 'D5', dur: 2 },
			'C6',
			'C6',
			'B5',
			'A5',
			'G5',
			'E5',
			'C5',
			'D5',
			{ pitch: 'E5', dur: 2 },
			'F5',
			'D5',
			'D5',
			'C#5',
			'D5',
			'E5',
			'C#5',
			{ pitch: 'A4', dur: 2 },
		],
	},
	{
		id: 22,
		name: 'Mountain King',
		clef: 'bass',
		key: 'Dm',
		noteSet: ['D2', 'E2', 'F2', 'G2', 'A2', 'Bb2', 'C#3', 'D3'],
		bpm: 62,
		travelSec: 5.0,
		// Grieg's creepy low theme in D minor (one flat, B♭). The climb resolves on
		// the raised leading tone C♯ — a sharp that cancels the key — the bass
		// counterpart to Greensleeves. The toughest read in the game.
		sequence: [
			'D2',
			'E2',
			'F2',
			'G2',
			'A2',
			'F2',
			'A2',
			'Bb2',
			'A2',
			'G2',
			'F2',
			{ pitch: 'E2', dur: 2 },
			'D2',
			'E2',
			'F2',
			'G2',
			'A2',
			'F2',
			'A2',
			'D3',
			'C#3',
			'A2',
			{ pitch: 'D3', dur: 2 },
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
 * Seconds per beat — the base spacing between successive leaves crossing the line.
 *
 * @param {Level} level
 * @returns {number}
 */
export function secondsPerBeat(level) {
	return 60 / level.bpm;
}

/**
 * @typedef {object} SeqNote
 * @property {string} name Note name (e.g. "E4", "F#4", "Bb3").
 * @property {number} midi
 * @property {number} dia Diatonic staff position (from the spelling, not the MIDI).
 * @property {'' | '#' | 'b'} acc The note's own accidental.
 * @property {string} letter Base letter A–G.
 * @property {number} beat Start beat within the song (cumulative, accounts for durations).
 * @property {number} durationBeats Length of the note in beats.
 */

/**
 * Pick a step between scale degrees for the random walk: mostly ±1, capped at a
 * ±2 leap so notes mostly step to neighbors early (spec §7).
 *
 * @param {() => number} rng
 * @returns {number}
 */
function pickStep(rng) {
	const steps = [-2, -1, -1, -1, 1, 1, 1, 2];
	return steps[Math.floor(rng() * steps.length)] ?? 1;
}

/**
 * Generate a constrained-random melody over `noteSet`: start on a landmark,
 * then walk by small steps, periodically snapping back toward a landmark so the
 * line stays anchored and singable.
 *
 * @param {string[]} noteSet
 * @param {number} length
 * @param {string[]} landmarks
 * @param {() => number} rng
 * @returns {string[]}
 */
function genPitches(noteSet, length, landmarks, rng) {
	const sorted = noteSet
		.map((name) => ({ name, midi: nameToMidi(name) }))
		.sort((a, b) => a.midi - b.midi);
	const landmarkIdx = sorted
		.map((e, i) => (landmarks.includes(e.name) ? i : -1))
		.filter((i) => i >= 0);
	const startPool = landmarkIdx.length ? landmarkIdx : [Math.floor(sorted.length / 2)];

	let idx = startPool[Math.floor(rng() * startPool.length)] ?? 0;
	const out = [sorted[idx]?.name ?? (sorted[0]?.name || 'C4')];
	for (let i = 1; i < length; i++) {
		if (landmarkIdx.length && rng() < 0.25) {
			idx = landmarkIdx[Math.floor(rng() * landmarkIdx.length)] ?? idx;
		} else {
			idx = Math.max(0, Math.min(sorted.length - 1, idx + pickStep(rng)));
		}
		out.push(sorted[idx]?.name ?? out[out.length - 1] ?? 'C4');
	}
	return out;
}

/**
 * Generate per-note durations. Uniform → all quarters; mixed → a weighted blend
 * of quarters, eighths, and halves, always ending on a half for a clean finish.
 *
 * @param {number} length
 * @param {'uniform' | 'mixed'} rhythm
 * @param {() => number} rng
 * @returns {number[]}
 */
function genDurations(length, rhythm, rng) {
	if (rhythm !== 'mixed') return new Array(length).fill(1);
	const choices = [1, 1, 1, 1, 2, 0.5, 0.5];
	const out = [];
	for (let i = 0; i < length; i++) {
		out.push(i === length - 1 ? 2 : (choices[Math.floor(rng() * choices.length)] ?? 1));
	}
	return out;
}

/**
 * Resolve a level into `{ name, midi, beat, durationBeats }` entries. Authored
 * sequences pass through; `'auto'` is generated from the level's note set and
 * rhythm. Pure (rng injected) so it's unit-testable. Kept separate from leaf
 * construction (state.js).
 *
 * @param {Level} level
 * @param {() => number} [rng]
 * @returns {SeqNote[]}
 */
export function buildSequence(level, rng = Math.random) {
	/** @type {Array<{ name: string, dur: number }>} */
	let entries;
	if (level.sequence === 'auto') {
		const length = level.length ?? 16;
		const rhythm = level.rhythm ?? 'uniform';
		const pitches = genPitches(level.noteSet, length, LANDMARKS[level.clef], rng);
		const durs = genDurations(length, rhythm, rng);
		entries = pitches.map((name, i) => ({ name, dur: durs[i] ?? 1 }));
	} else {
		entries = level.sequence.map((e) =>
			typeof e === 'string' ? { name: e, dur: 1 } : { name: e.pitch, dur: e.dur },
		);
	}

	let beat = 0;
	return entries.map((e) => {
		const p = parseName(e.name);
		const note = {
			name: e.name,
			midi: p.midi,
			dia: p.dia,
			acc: p.acc,
			letter: p.letter,
			beat,
			durationBeats: e.dur,
		};
		beat += e.dur;
		return note;
	});
}
