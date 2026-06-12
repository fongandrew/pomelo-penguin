import { describe, expect, it } from 'vitest';

import { STICK_RANGE, stickAxis } from '../../public/panda-roll/src/input.js';

describe('virtual stick', () => {
	it('maps drag distance to a clamped steer axis', () => {
		expect(stickAxis(0)).toBe(0);
		expect(stickAxis(STICK_RANGE / 2)).toBeCloseTo(0.5);
		expect(stickAxis(STICK_RANGE)).toBe(1);
		expect(stickAxis(-STICK_RANGE)).toBe(-1);
	});

	it('clamps past the range — dragging further never oversteers', () => {
		expect(stickAxis(STICK_RANGE * 10)).toBe(1);
		expect(stickAxis(-STICK_RANGE * 10)).toBe(-1);
	});
});
