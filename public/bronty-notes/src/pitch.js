/**
 * Music-theory leaf module: the one source of truth for how a pitch maps to a
 * staff position, a frequency, a letter name, and a keyboard key. Pure and
 * dependency-free, so it's trivially unit-testable. The leaf renderer and
 * Bronty's neck-emergence point both derive their vertical position from
 * `diatonic()` here, so they can never disagree (spec §2).
 *
 * Both clefs share this module: `keyboardLayout(clef)` produces the two-octave
 * window the on-screen + computer keyboard show (treble C4–C6, bass C2–C4),
 * always pivoting on Middle C. `MIDI_INFO`/`NAME_TO_MIDI` cover the full C2–C6
 * span so any note in either clef resolves.
 */

/** @type {Record<string, number>} Letter → index within an octave (C=0 … B=6). */
export const LETTER_IDX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };

/** Semitone-within-octave → natural letter (undefined for the 5 black keys). @type {Record<number, string>} */
const SEMI_TO_LETTER = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B' };

/** Lowest / highest MIDI the game knows about (C2 … C6) — both clef windows. */
const LOW_MIDI = 36; // C2
const HIGH_MIDI = 84; // C6

/**
 * Diatonic staff position: a monotonic integer where each step is one staff
 * position (line→space→line). Used as the vertical coordinate for notes.
 *
 * @param {string} letter One of C D E F G A B.
 * @param {number} octave Scientific-pitch octave number.
 * @returns {number}
 */
export function diatonic(letter, octave) {
	const idx = LETTER_IDX[letter];
	if (idx === undefined) throw new Error(`bad note letter: ${letter}`);
	return octave * 7 + idx;
}

/**
 * MIDI note number → frequency in Hz (equal temperament, A4 = 440).
 *
 * @param {number} midi
 * @returns {number}
 */
export function midiToFreq(midi) {
	return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Info about a playable pitch: its letter (with `#` for accidentals), octave,
 * and diatonic staff position. A sharp shares its natural's line/space — that's
 * how it's notated (C♯ sits on C's line with a ♯), so the letter pops up at the
 * same height as the plain note.
 *
 * @typedef {object} PitchInfo
 * @property {string} letter
 * @property {number} octave
 * @property {number} dia
 */

/**
 * Derive a PitchInfo from a MIDI number.
 *
 * @param {number} midi
 * @returns {PitchInfo}
 */
export function midiToInfo(midi) {
	const semitone = ((midi % 12) + 12) % 12;
	const octave = Math.floor(midi / 12) - 1;
	const natural = SEMI_TO_LETTER[semitone];
	if (natural !== undefined) {
		return { letter: natural, octave, dia: diatonic(natural, octave) };
	}
	const lower = SEMI_TO_LETTER[semitone - 1];
	if (lower === undefined) throw new Error(`bad semitone: ${semitone}`);
	return { letter: lower + '#', octave, dia: diatonic(lower, octave) };
}

/** @type {Record<number, PitchInfo>} MIDI → PitchInfo across the full C2–C6 span. */
export const MIDI_INFO = {};
/** @type {Record<string, number>} Note name (e.g. "C4", "G4") → MIDI number. */
export const NAME_TO_MIDI = {};
for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) {
	const info = midiToInfo(midi);
	MIDI_INFO[midi] = info;
	if (!info.letter.includes('#')) NAME_TO_MIDI[`${info.letter}${info.octave}`] = midi;
}

/**
 * Physical key template: each computer key and its semitone offset above the
 * window's low C. Two rows = two octaves (spec §4), pivoting on the low C key
 * `z`. The same physical layout is reused for both clefs; only the base MIDI
 * shifts, so a parent's muscle memory carries across clefs.
 *
 * @type {Array<[string, number]>}
 */
const KEY_TEMPLATE = [
	['z', 0],
	['s', 1],
	['x', 2],
	['d', 3],
	['c', 4],
	['v', 5],
	['g', 6],
	['b', 7],
	['h', 8],
	['n', 9],
	['j', 10],
	['m', 11],
	['q', 12],
	['2', 13],
	['w', 14],
	['3', 15],
	['e', 16],
	['r', 17],
	['5', 18],
	['t', 19],
	['6', 20],
	['y', 21],
	['7', 22],
	['u', 23],
	['i', 24],
];

/**
 * @typedef {object} KeyboardLayout
 * @property {Array<[string, number, number]>} white White keys as `[letter, octave, midi]`.
 * @property {Array<[number, number]>} black Black keys as `[whiteIndexItSitsAfter, midi]`.
 * @property {Record<string, number>} keymap Computer key → MIDI for this clef.
 * @property {number} lowMidi MIDI of the window's low C.
 */

/**
 * The two-octave keyboard window for a clef: treble pivots up from Middle C
 * (C4–C6), bass pivots down (C2–C4). 15 white keys + 10 black keys either way.
 *
 * @param {'treble' | 'bass'} clef
 * @returns {KeyboardLayout}
 */
export function keyboardLayout(clef) {
	const lowMidi = clef === 'bass' ? LOW_MIDI : 60; // bass C2 (36), treble C4 (60)
	/** @type {Array<[string, number, number]>} */
	const white = [];
	/** @type {Array<[number, number]>} */
	const black = [];
	/** @type {Record<string, number>} */
	const keymap = {};
	for (const [key, offset] of KEY_TEMPLATE) {
		const midi = lowMidi + offset;
		keymap[key] = midi;
		const info = MIDI_INFO[midi];
		if (!info) continue;
		if (info.letter.includes('#')) {
			black.push([white.length - 1, midi]);
		} else {
			white.push([info.letter, info.octave, midi]);
		}
	}
	return { white, black, keymap, lowMidi };
}

const TREBLE = keyboardLayout('treble');
/** Treble white keys (default board), `[letter, octave, midi]`. @type {Array<[string, number, number]>} */
export const WHITE = TREBLE.white;
/** Treble black keys, `[whiteIndexItSitsAfter, midi]`. @type {Array<[number, number]>} */
export const BLACK = TREBLE.black;
/** Treble computer-key → MIDI. @type {Record<string, number>} */
export const KEYMAP = TREBLE.keymap;

/**
 * Resolve a note name like "E4" to its MIDI number, throwing on anything outside
 * the known range (typos in level data should fail loudly, not silently misplay).
 *
 * @param {string} name
 * @returns {number}
 */
export function nameToMidi(name) {
	const midi = NAME_TO_MIDI[name];
	if (midi === undefined) throw new Error(`unknown note name: ${name}`);
	return midi;
}
