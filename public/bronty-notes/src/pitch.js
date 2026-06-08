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

/** @type {Record<string, number>} Letter → its natural semitone within an octave. */
const LETTER_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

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
 * The conventional ("more obvious") spelling for each pitch class, used when a
 * note has no musical context to spell it — free play, or a wrong press. Black
 * keys default to the common name a casual reader expects: B♭ not A♯, E♭ not D♯,
 * A♭ not G♯, but C♯/F♯ (where the sharp is the common one). Inside a song the
 * authored spelling wins; this is only the fallback. @type {Record<number, [string, '' | '#' | 'b']>}
 */
const COMMON_PC = {
	0: ['C', ''],
	1: ['C', '#'],
	2: ['D', ''],
	3: ['E', 'b'],
	4: ['E', ''],
	5: ['F', ''],
	6: ['F', '#'],
	7: ['G', ''],
	8: ['A', 'b'],
	9: ['A', ''],
	10: ['B', 'b'],
	11: ['B', ''],
};

/**
 * The common-spelling info for a MIDI note: its display label (with a ♯/♭ glyph)
 * and the diatonic position of that spelling, so a free-play popup or a wrong-note
 * readout shows the obvious name on the right staff line (B♭ on the B line).
 *
 * @param {number} midi
 * @returns {{ letter: string, acc: '' | '#' | 'b', dia: number, label: string }}
 */
export function commonInfo(midi) {
	const pc = ((midi % 12) + 12) % 12;
	const [letter, acc] = COMMON_PC[pc] ?? ['C', ''];
	const octave = Math.floor(midi / 12) - 1;
	const label = letter + (acc === '#' ? '♯' : acc === 'b' ? '♭' : '');
	return { letter, acc, dia: diatonic(letter, octave), label };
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
 * A note name parsed into its spelling. The accidental shifts the MIDI number but
 * NOT the diatonic position — that's the whole point of spelling: B♭ and A♯ are
 * the same key (`midi` 58) yet sit on different staff lines (`dia` of B vs A), so
 * the renderer must keep the authored spelling rather than re-deriving from MIDI.
 *
 * @typedef {object} PitchSpelling
 * @property {string} letter Base letter A–G (no accidental).
 * @property {'' | '#' | 'b'} acc The accidental, if any.
 * @property {number} octave
 * @property {number} midi
 * @property {number} dia Diatonic staff position (accidental-independent).
 */

/**
 * Parse a note name like "E4", "F#4", or "Bb3" into its spelling. Accepts an
 * optional `#`/`b` between the letter and octave. Throws on a malformed name or
 * one outside the playable C2–C6 span, so typos in level data fail loudly.
 *
 * @param {string} name
 * @returns {PitchSpelling}
 */
export function parseName(name) {
	const m = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(name);
	if (!m) throw new Error(`unknown note name: ${name}`);
	const letter = (m[1] ?? '').toUpperCase();
	const acc = /** @type {'' | '#' | 'b'} */ (m[2] ?? '');
	const octave = Number(m[3]);
	const base = LETTER_SEMI[letter];
	if (base === undefined) throw new Error(`bad note letter: ${name}`);
	const midi = (octave + 1) * 12 + base + (acc === '#' ? 1 : acc === 'b' ? -1 : 0);
	if (midi < LOW_MIDI || midi > HIGH_MIDI) throw new Error(`note out of range: ${name}`);
	return { letter, acc, octave, midi, dia: diatonic(letter, octave) };
}

/**
 * Resolve a note name like "E4" or "F#4" to its MIDI number, throwing on anything
 * malformed or outside the known range (typos in level data should fail loudly,
 * not silently misplay).
 *
 * @param {string} name
 * @returns {number}
 */
export function nameToMidi(name) {
	return parseName(name).midi;
}

/** Canonical key-signature accidental order, and the staff octave for each. */
const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
/** @type {Record<'treble' | 'bass', number[]>} Octave for the i-th sharp, per clef. */
const SHARP_OCT = { treble: [5, 5, 5, 5, 4, 5, 4], bass: [3, 3, 3, 3, 2, 3, 2] };
/** @type {Record<'treble' | 'bass', number[]>} Octave for the i-th flat, per clef. */
const FLAT_OCT = { treble: [4, 5, 4, 5, 4, 5, 4], bass: [2, 3, 2, 3, 2, 3, 2] };

/**
 * @typedef {object} KeySigMark
 * @property {string} letter The altered letter (A–G).
 * @property {'#' | 'b'} acc
 * @property {number} dia Diatonic position the symbol sits at on the staff.
 */

/**
 * Resolve a key signature's accidentals (e.g. `['F#', 'C#']`) into staff marks at
 * their canonical positions for the given clef, in left-to-right drawing order.
 *
 * @param {string[]} accidentals
 * @param {'treble' | 'bass'} clef
 * @returns {KeySigMark[]}
 */
export function keySigMarks(accidentals, clef) {
	return accidentals.map((a) => {
		const letter = a[0] ?? '';
		const acc = /** @type {'#' | 'b'} */ (a.slice(1));
		const order = acc === '#' ? SHARP_ORDER : FLAT_ORDER;
		const octs = acc === '#' ? SHARP_OCT[clef] : FLAT_OCT[clef];
		const octave = octs[order.indexOf(letter)] ?? 4;
		return { letter, acc, dia: diatonic(letter, octave) };
	});
}

/**
 * Build a letter → accidental lookup from a key signature, used to decide whether
 * a note's accidental is implied by the key (suppress its symbol) or contradicts
 * it (draw a natural).
 *
 * @param {string[]} accidentals
 * @returns {Record<string, '#' | 'b'>}
 */
export function keyLetterMap(accidentals) {
	/** @type {Record<string, '#' | 'b'>} */
	const map = {};
	for (const a of accidentals) {
		const letter = a[0];
		if (letter) map[letter] = /** @type {'#' | 'b'} */ (a.slice(1));
	}
	return map;
}
