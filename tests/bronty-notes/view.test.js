import { describe, expect, it } from 'vitest';

import { computeLayout, scrollSpeed, yForDia } from '../../public/bronty-notes/src/view.js';

const VIEW = { w: 1024, h: 600, dpr: 1 };

describe('computeLayout', () => {
	it('anchors on the treble middle line (B4) by default', () => {
		const layout = computeLayout(VIEW, 'treble');
		// A note on the anchor line sits exactly at centerY.
		expect(yForDia(layout, layout.anchorDia)).toBeCloseTo(layout.centerY);
		// Treble: bottom line E4, top line F5, landmark G4, treble glyph.
		expect(layout.glyph).toBe('\u{1D11E}');
	});

	it('re-anchors for bass (middle line D3, F-line landmark, bass glyph)', () => {
		const layout = computeLayout(VIEW, 'bass');
		expect(layout.glyph).toBe('\u{1D122}');
		// The bass landmark (F3, 4th line) sits above its anchor (D3) → smaller Y.
		expect(yForDia(layout, layout.landmarkDia)).toBeLessThan(layout.centerY);
		expect(layout.topLineDia).toBeGreaterThan(layout.bottomLineDia);
	});
});

describe('scrollSpeed', () => {
	it('is faster for a shorter travel time', () => {
		const layout = computeLayout(VIEW, 'treble');
		const slow = scrollSpeed(VIEW, layout, 6.5);
		const fast = scrollSpeed(VIEW, layout, 4.0);
		expect(fast).toBeGreaterThan(slow);
		// A leaf crosses (w - hitX) px in `travelSec` seconds.
		expect(slow).toBeCloseTo((VIEW.w - layout.hitX) / 6.5);
	});
});
