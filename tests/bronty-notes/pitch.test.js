import { describe, expect, it } from 'vitest';

import {
	commonInfo,
	diatonic,
	keyboardLayout,
	keyLetterMap,
	keySigMarks,
	MIDI_INFO,
	midiToFreq,
	NAME_TO_MIDI,
	nameToMidi,
	parseName,
} from '../../public/bronty-notes/src/pitch.js';

describe('diatonic', () => {
	it('advances by one per letter and by seven per octave', () => {
		expect(diatonic('C', 4)).toBe(28);
		expect(diatonic('D', 4)).toBe(29);
		expect(diatonic('C', 5)).toBe(35);
		// Treble middle line is B4.
		expect(diatonic('B', 4)).toBe(34);
	});

	it('throws on a bad letter', () => {
		expect(() => diatonic('H', 4)).toThrow();
	});
});

describe('midiToFreq', () => {
	it('puts A4 at 440 Hz and Middle C near 261.6', () => {
		expect(midiToFreq(69)).toBeCloseTo(440);
		expect(midiToFreq(60)).toBeCloseTo(261.63, 1);
	});
});

describe('MIDI_INFO / NAME_TO_MIDI', () => {
	it('maps Middle C and Treble G consistently', () => {
		expect(NAME_TO_MIDI['C4']).toBe(60);
		expect(NAME_TO_MIDI['G4']).toBe(67);
		expect(MIDI_INFO[60]).toEqual({ letter: 'C', octave: 4, dia: diatonic('C', 4) });
		expect(MIDI_INFO[67]?.letter).toBe('G');
	});

	it('places a sharp on the same staff line as its natural', () => {
		// 61 = C#4, notated on C4's line (with a sharp).
		expect(MIDI_INFO[61]?.letter).toBe('C#');
		expect(MIDI_INFO[61]?.dia).toBe(diatonic('C', 4));
	});
});

describe('nameToMidi', () => {
	it('resolves valid names across both clef ranges and throws on unknown ones', () => {
		expect(nameToMidi('E4')).toBe(64);
		expect(nameToMidi('F3')).toBe(53); // bass landmark resolves now
		expect(nameToMidi('C2')).toBe(36);
		expect(() => nameToMidi('Z9')).toThrow();
	});

	it('resolves accidental names', () => {
		expect(nameToMidi('F#4')).toBe(66);
		expect(nameToMidi('Bb3')).toBe(58);
		expect(() => nameToMidi('C7')).toThrow(); // out of the playable range
	});
});

describe('parseName', () => {
	it('spells B♭ and A♯ as the same key on different staff lines', () => {
		const bFlat = parseName('Bb3');
		const aSharp = parseName('A#3');
		// Same sounding pitch …
		expect(bFlat.midi).toBe(aSharp.midi);
		// … but the accidental shifts MIDI, not the diatonic position, so they sit
		// on the B line vs the A line respectively.
		expect(bFlat.dia).toBe(diatonic('B', 3));
		expect(aSharp.dia).toBe(diatonic('A', 3));
		expect(bFlat.dia).not.toBe(aSharp.dia);
		expect(bFlat.acc).toBe('b');
		expect(aSharp.acc).toBe('#');
	});

	it('a sharp shares its natural letter and staff line', () => {
		const fSharp = parseName('F#4');
		expect(fSharp.letter).toBe('F');
		expect(fSharp.dia).toBe(diatonic('F', 4));
		expect(parseName('F4').acc).toBe('');
	});
});

describe('keySigMarks / keyLetterMap', () => {
	it('places the treble sharps at their canonical staff positions, in order', () => {
		const marks = keySigMarks(['F#', 'C#'], 'treble');
		expect(marks.map((m) => m.letter)).toEqual(['F', 'C']);
		expect(marks[0]?.dia).toBe(diatonic('F', 5)); // F♯ on the top line
		expect(marks[1]?.dia).toBe(diatonic('C', 5)); // C♯ in the third space
	});

	it('places a treble flat on its line and maps the letter for cancellation', () => {
		const marks = keySigMarks(['Bb'], 'treble');
		expect(marks[0]?.dia).toBe(diatonic('B', 4)); // B♭ on the middle line
		expect(keyLetterMap(['Bb'])).toEqual({ B: 'b' });
		expect(keyLetterMap(['F#', 'C#'])).toEqual({ F: '#', C: '#' });
	});
});

describe('commonInfo', () => {
	it('spells black keys with the obvious name (B♭ over A♯) on the matching line', () => {
		// 70 = A♯4 / B♭4 → the common name is B♭, on the B line.
		expect(commonInfo(70).label).toBe('B♭');
		expect(commonInfo(70).dia).toBe(diatonic('B', 4));
		expect(commonInfo(63).label).toBe('E♭'); // not D♯
		expect(commonInfo(68).label).toBe('A♭'); // not G♯
		// C♯/F♯ keep the sharp (the common one there).
		expect(commonInfo(61).label).toBe('C♯');
		expect(commonInfo(66).label).toBe('F♯');
	});

	it('leaves white keys as plain letters', () => {
		expect(commonInfo(60).label).toBe('C');
		expect(commonInfo(67).label).toBe('G');
		expect(commonInfo(67).dia).toBe(diatonic('G', 4));
	});
});

describe('keyboardLayout', () => {
	it('treble spans C4–C6 with 15 white + 10 black keys, z mapped to C4', () => {
		const tb = keyboardLayout('treble');
		expect(tb.white).toHaveLength(15);
		expect(tb.black).toHaveLength(10);
		expect(tb.lowMidi).toBe(60);
		expect(tb.keymap['z']).toBe(60);
		expect(tb.keymap['i']).toBe(84);
		expect(tb.white[0]).toEqual(['C', 4, 60]);
	});

	it('bass re-anchors down to C2–C4 with the same physical keys', () => {
		const bs = keyboardLayout('bass');
		expect(bs.white).toHaveLength(15);
		expect(bs.black).toHaveLength(10);
		expect(bs.lowMidi).toBe(36);
		expect(bs.keymap['z']).toBe(36); // same key, two octaves down
		expect(bs.keymap['i']).toBe(60); // … up to Middle C
		expect(bs.white[0]).toEqual(['C', 2, 36]);
		expect(bs.white[bs.white.length - 1]).toEqual(['C', 4, 60]);
	});
});
