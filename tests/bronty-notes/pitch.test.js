import { describe, expect, it } from 'vitest';

import {
	diatonic,
	keyboardLayout,
	MIDI_INFO,
	midiToFreq,
	NAME_TO_MIDI,
	nameToMidi,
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

	it('places a black key a half-step above its natural neighbor', () => {
		// 61 = C#4, borrows C4's line + 0.5.
		expect(MIDI_INFO[61]?.letter).toBe('C#');
		expect(MIDI_INFO[61]?.dia).toBeCloseTo(diatonic('C', 4) + 0.5);
	});
});

describe('nameToMidi', () => {
	it('resolves valid names across both clef ranges and throws on unknown ones', () => {
		expect(nameToMidi('E4')).toBe(64);
		expect(nameToMidi('F3')).toBe(53); // bass landmark resolves now
		expect(nameToMidi('C2')).toBe(36);
		expect(() => nameToMidi('Z9')).toThrow();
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
