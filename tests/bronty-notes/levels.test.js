import { describe, expect, it } from 'vitest';

import {
	buildSequence,
	getLevel,
	LEVELS,
	nextLevelId,
	secondsPerBeat,
} from '../../public/bronty-notes/src/levels.js';
import { nameToMidi } from '../../public/bronty-notes/src/pitch.js';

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

describe('buildSequence', () => {
	it('resolves names to midi and numbers the beats', () => {
		const level = getLevel(1);
		const seq = buildSequence(level);
		expect(seq).toHaveLength(level.sequence.length);
		const first = seq[0];
		if (!first) throw new Error('empty sequence');
		expect(first.name).toBe(level.sequence[0]);
		expect(first.midi).toBe(nameToMidi(level.sequence[0] ?? ''));
		expect(first.beat).toBe(0);
		expect(seq[seq.length - 1]?.beat).toBe(level.sequence.length - 1);
	});

	it('every level only uses notes that are playable', () => {
		for (const level of LEVELS) {
			for (const name of level.sequence) {
				expect(() => nameToMidi(name)).not.toThrow();
			}
		}
	});
});
