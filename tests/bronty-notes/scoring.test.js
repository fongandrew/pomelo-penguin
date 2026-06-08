import { describe, expect, it } from 'vitest';

import { TUNING } from '../../public/bronty-notes/src/constants.js';
import {
	findTargetLeaf,
	gradeTiming,
	hitWindowSec,
	leafX,
} from '../../public/bronty-notes/src/scoring.js';
import { scrollSpeed } from '../../public/bronty-notes/src/view.js';
import { makeState } from './helpers.js';

/**
 * @param {Partial<import('../../public/bronty-notes/src/state.js').Leaf>} over
 * @returns {import('../../public/bronty-notes/src/state.js').Leaf}
 */
function leaf(over) {
	return {
		name: 'C4',
		midi: 60,
		index: 0,
		dia: 28,
		letter: 'C',
		acc: '',
		beat: 0,
		durationBeats: 1,
		tAtLine: 5,
		state: 'pending',
		eatT: 0,
		missT: 0,
		perfect: false,
		...over,
	};
}

describe('leafX', () => {
	it('sits on the hit line exactly when clock === tAtLine', () => {
		const { layout, view } = makeState();
		const speed = scrollSpeed(view, layout);
		expect(leafX(leaf({ tAtLine: 5 }), layout, speed, 5)).toBeCloseTo(layout.hitX);
		// One second early → one speed-unit to the right.
		expect(leafX(leaf({ tAtLine: 5 }), layout, speed, 4)).toBeCloseTo(layout.hitX + speed);
	});
});

describe('hitWindowSec', () => {
	it('widens as the scroll slows', () => {
		const { layout } = makeState();
		expect(hitWindowSec(layout, 100)).toBeGreaterThan(hitWindowSec(layout, 200));
	});
});

describe('findTargetLeaf', () => {
	it('returns the nearest pending leaf inside the crossing window', () => {
		const { layout, view } = makeState();
		const speed = scrollSpeed(view, layout);
		const leaves = [leaf({ tAtLine: 5, name: 'A' }), leaf({ tAtLine: 5.1, name: 'B' })];
		const found = findTargetLeaf(leaves, layout, speed, 5.05);
		expect(found?.name).toBe('A'); // |5-5.05|=0.05 beats |5.1-5.05|=0.05? equal → first wins
	});

	it('ignores leaves outside the window and non-pending leaves', () => {
		const { layout, view } = makeState();
		const speed = scrollSpeed(view, layout);
		const far = leaf({ tAtLine: 50 });
		const done = leaf({ tAtLine: 5, state: 'hit' });
		expect(findTargetLeaf([far, done], layout, speed, 5)).toBeNull();
	});
});

describe('gradeTiming', () => {
	it('grades by closeness to the beat center', () => {
		expect(gradeTiming(0)).toBe('perfect');
		expect(gradeTiming(TUNING.perfect)).toBe('perfect');
		expect(gradeTiming(TUNING.perfect + 0.001)).toBe('good');
		expect(gradeTiming(TUNING.good)).toBe('good');
		expect(gradeTiming(TUNING.good + 0.001)).toBe('hit');
	});
});
