import { describe, expect, it } from 'vitest';

import { computeDt } from '../../public/duck-boat/src/loop.js';

describe('computeDt', () => {
	it('converts the frame delta to seconds', () => {
		expect(computeDt(1016, 1000)).toBeCloseTo(0.016);
	});

	it('caps a long gap (backgrounded tab) at 50ms', () => {
		expect(computeDt(5000, 0)).toBe(0.05);
	});
});
