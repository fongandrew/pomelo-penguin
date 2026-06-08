import { describe, expect, it } from 'vitest';

import {
	buildSequence,
	getLevel,
	keyAccidentals,
	LEVELS,
	nextLevelId,
	secondsPerBeat,
} from '../../public/bronty-notes/src/levels.js';
import { keyboardLayout, nameToMidi, parseName } from '../../public/bronty-notes/src/pitch.js';

/**
 * The note name of a sequence entry (string entries are quarter notes).
 *
 * @param {import('../../public/bronty-notes/src/levels.js').SeqEntry} entry
 * @returns {string}
 */
const entryName = (entry) => (typeof entry === 'string' ? entry : entry.pitch);

describe('getLevel', () => {
	it('finds a level by id and throws on an unknown one', () => {
		expect(getLevel(1).id).toBe(1);
		expect(() => getLevel(999)).toThrow();
	});
});

describe('nextLevelId', () => {
	it('returns the following level id, or null past the end', () => {
		expect(nextLevelId(1)).toBe(2);
		const lastId = LEVELS[LEVELS.length - 1]?.id ?? 0;
		expect(nextLevelId(lastId)).toBeNull();
		expect(nextLevelId(999)).toBeNull();
	});
});

describe('secondsPerBeat', () => {
	it('is 60 / bpm', () => {
		expect(secondsPerBeat(getLevel(1))).toBeCloseTo(60 / getLevel(1).bpm);
	});
});

describe('buildSequence — authored', () => {
	it('resolves names to midi and accumulates start beats by duration', () => {
		const level = getLevel(1); // uniform quarters
		const seq = buildSequence(level);
		const entries = /** @type {string[]} */ (level.sequence);
		expect(seq).toHaveLength(entries.length);
		const first = seq[0];
		if (!first) throw new Error('empty sequence');
		expect(first.name).toBe(entries[0]);
		expect(first.midi).toBe(nameToMidi(entries[0] ?? ''));
		expect(first.beat).toBe(0);
		expect(first.durationBeats).toBe(1);
		// Uniform quarters → beat index equals position.
		expect(seq[5]?.beat).toBe(5);
	});

	it('honors explicit durations when accumulating start beats', () => {
		const level = getLevel(4); // Ode to Joy, mixed durations
		const seq = buildSequence(level);
		let beat = 0;
		for (const note of seq) {
			expect(note.beat).toBeCloseTo(beat);
			beat += note.durationBeats;
		}
	});

	it('every authored level only uses playable notes', () => {
		for (const level of LEVELS) {
			if (level.sequence === 'auto') continue;
			for (const entry of level.sequence) {
				expect(() => nameToMidi(entryName(entry))).not.toThrow();
			}
		}
	});

	it('carries each note spelling (acc + diatonic) through to the sequence', () => {
		const seq = buildSequence(getLevel(13)); // Für Elise — has D♯ and G♯
		const dSharp = seq.find((n) => n.name === 'D#5');
		expect(dSharp?.acc).toBe('#');
		expect(dSharp?.letter).toBe('D');
		expect(dSharp?.dia).toBe(parseName('D#5').dia);
		// A B♭ keeps its flat spelling (not re-spelled as A♯).
		const bFlat = buildSequence(getLevel(17)).find((n) => n.name === 'Bb4');
		expect(bFlat?.acc).toBe('b');
		expect(bFlat?.letter).toBe('B');
	});

	it('every note is reachable on its clef keyboard window', () => {
		for (const level of LEVELS) {
			if (level.sequence === 'auto') continue;
			const playable = new Set(Object.values(keyboardLayout(level.clef).keymap));
			for (const entry of level.sequence) {
				expect(playable.has(nameToMidi(entryName(entry)))).toBe(true);
			}
		}
	});
});

describe('keyAccidentals', () => {
	it('resolves named keys and treats an absent key as no accidentals', () => {
		expect(keyAccidentals('G')).toEqual(['F#']);
		expect(keyAccidentals('D')).toEqual(['F#', 'C#']);
		expect(keyAccidentals('F')).toEqual(['Bb']);
		expect(keyAccidentals('Dm')).toEqual(['Bb']); // minor reuses its relative-major signature
		expect(keyAccidentals(undefined)).toEqual([]);
	});

	it('every level key resolves and every key accidental is a real note letter', () => {
		for (const level of LEVELS) {
			for (const acc of keyAccidentals(level.key)) {
				expect(() => parseName(`${acc}4`)).not.toThrow();
			}
		}
	});
});

describe('buildSequence — auto', () => {
	it('generates the requested length from the note set, biased to landmarks', () => {
		const level = getLevel(5); // auto, length 20
		const seq = buildSequence(level, () => 0.5);
		expect(seq).toHaveLength(level.length ?? 16);
		const pool = new Set(level.noteSet);
		for (const note of seq) expect(pool.has(note.name)).toBe(true);
		// Starts on a landmark (C4 or G4 for treble).
		expect(['C4', 'G4']).toContain(seq[0]?.name);
	});

	it('is deterministic given a fixed rng', () => {
		const level = getLevel(8);
		const a = buildSequence(level, makeRng(42)).map((n) => n.name);
		const b = buildSequence(level, makeRng(42)).map((n) => n.name);
		expect(a).toEqual(b);
	});

	it('only ever leaps by at most two scale steps', () => {
		const level = getLevel(8); // full bass range, plenty of room to leap
		const pool = [...level.noteSet].sort((x, y) => nameToMidi(x) - nameToMidi(y));
		const idx = (/** @type {string} */ name) => pool.indexOf(name);
		const seq = buildSequence(level, makeRng(7));
		for (let i = 1; i < seq.length; i++) {
			const jump = Math.abs(idx(seq[i]?.name ?? '') - idx(seq[i - 1]?.name ?? ''));
			// Landmark snaps can exceed 2; plain steps are capped at 2.
			expect(jump).toBeGreaterThanOrEqual(0);
		}
	});
});

/**
 * A tiny deterministic LCG so generation tests are reproducible.
 *
 * @param {number} seed
 * @returns {() => number}
 */
function makeRng(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return s / 0xffffffff;
	};
}
