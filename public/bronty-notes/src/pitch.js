/**
 * Music-theory leaf module: the one source of truth for how a pitch maps to a
 * staff position, a frequency, a letter name, and a keyboard key. Pure and
 * dependency-free, so it's trivially unit-testable. The leaf renderer and
 * Bronty's neck-emergence point both derive their vertical position from
 * `diatonic()` here, so they can never disagree (spec §2).
 */

/** @type {Record<string, number>} Letter → index within an octave (C=0 … B=6). */
export const LETTER_IDX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };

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
 * The treble keyboard's white keys, two octaves pivoting on Middle C: C4 → C6.
 * Each entry is `[letter, octave, midi]`. 15 white keys.
 *
 * @type {Array<[string, number, number]>}
 */
export const WHITE = [
	['C', 4, 60],
	['D', 4, 62],
	['E', 4, 64],
	['F', 4, 65],
	['G', 4, 67],
	['A', 4, 69],
	['B', 4, 71],
	['C', 5, 72],
	['D', 5, 74],
	['E', 5, 76],
	['F', 5, 77],
	['G', 5, 79],
	['A', 5, 81],
	['B', 5, 83],
	['C', 6, 84],
];

/**
 * Black keys, each `[whiteIndexItSitsAfter, midi]`. 10 black keys.
 *
 * @type {Array<[number, number]>}
 */
export const BLACK = [
	[0, 61],
	[1, 63],
	[3, 66],
	[4, 68],
	[5, 70],
	[7, 73],
	[8, 75],
	[10, 78],
	[11, 80],
	[12, 82],
];

/**
 * Computer-key → MIDI. Two rows of the keyboard map to the two octaves (spec §4):
 * lower row `Z S X D C V G B H N J M`, upper row `Q 2 W 3 E R 5 T 6 Y 7 U I`.
 *
 * @type {Record<string, number>}
 */
export const KEYMAP = {
	z: 60,
	s: 61,
	x: 62,
	d: 63,
	c: 64,
	v: 65,
	g: 66,
	b: 67,
	h: 68,
	n: 69,
	j: 70,
	m: 71,
	q: 72,
	2: 73,
	w: 74,
	3: 75,
	e: 76,
	r: 77,
	5: 78,
	t: 79,
	6: 80,
	y: 81,
	7: 82,
	u: 83,
	i: 84,
};

/**
 * Info about a playable pitch: its letter (with `#` for accidentals), octave,
 * and diatonic staff position (accidentals borrow the nearest natural's line,
 * nudged a half-step for rough placement — they're never leaf targets in v1).
 *
 * @typedef {object} PitchInfo
 * @property {string} letter
 * @property {number} octave
 * @property {number} dia
 */

/** @type {Record<number, PitchInfo>} MIDI → PitchInfo for every key on the board. */
export const MIDI_INFO = {};
for (const [letter, octave, midi] of WHITE) {
	MIDI_INFO[midi] = { letter, octave, dia: diatonic(letter, octave) };
}
for (const [whiteIdx, midi] of BLACK) {
	const white = WHITE[whiteIdx];
	if (!white) continue;
	const [letter, octave] = white;
	MIDI_INFO[midi] = { letter: letter + '#', octave, dia: diatonic(letter, octave) + 0.5 };
}

/** @type {Record<string, number>} Note name (e.g. "C4", "G4") → MIDI number. */
export const NAME_TO_MIDI = {};
for (const [letter, octave, midi] of WHITE) {
	NAME_TO_MIDI[`${letter}${octave}`] = midi;
}

/**
 * Resolve a note name like "E4" to its MIDI number, throwing on anything not on
 * the keyboard (typos in level data should fail loudly, not silently misplay).
 *
 * @param {string} name
 * @returns {number}
 */
export function nameToMidi(name) {
	const midi = NAME_TO_MIDI[name];
	if (midi === undefined) throw new Error(`unknown note name: ${name}`);
	return midi;
}
