import { describe, expect, it } from 'vitest';

import {
	diatonic,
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
	it('resolves valid names and throws on unknown ones', () => {
		expect(nameToMidi('E4')).toBe(64);
		expect(() => nameToMidi('Z9')).toThrow();
	});
});
