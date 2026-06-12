import { describe, expect, it } from 'vitest';

import { computeDt } from '../../public/panda-roll/src/loop.js';

describe('computeDt', () => {
	it('converts ms timestamps to seconds', () => {
		expect(computeDt(1016, 1000)).toBeCloseTo(0.016);
	});

	it('caps long gaps so a backgrounded tab cannot fast-forward', () => {
		expect(computeDt(5000, 0)).toBe(0.033);
	});
});
