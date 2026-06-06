import { describe, expect, it } from 'vitest';

import { computeDt } from '../../public/bronty-notes/src/loop.js';

describe('computeDt', () => {
	it('converts ms to seconds', () => {
		expect(computeDt(1016, 1000)).toBeCloseTo(0.016);
	});

	it('caps a long gap at the 30fps floor', () => {
		expect(computeDt(5000, 1000)).toBe(0.033);
	});
});
