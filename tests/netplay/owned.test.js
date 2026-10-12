import { describe, expect, it } from 'vitest';

import {
	INTERP_DELAY_MS,
	lerpAngle,
	lerpNumber,
	MAX_EXTRAPOLATE_MS,
	OwnedBuffer,
	TELEPORT_GAP_MS,
} from '../../packages/netplay/src/owned.js';

/** @returns {OwnedBuffer<number>} */
function buffer() {
	return new OwnedBuffer(lerpNumber);
}

describe('OwnedBuffer', () => {
	it('returns nothing for a slot it has never seen', () => {
		expect(buffer().sample(0, 1000)).toBeNull();
	});

	it('interpolates between the two samples bracketing the render time', () => {
		const buf = buffer();
		buf.push(0, 1000, 100);
		buf.push(0, 1100, 200);
		// Rendering INTERP_DELAY_MS behind: at serverNow 1100+delay we want t=1100.
		const mid = buf.sample(0, 1050 + INTERP_DELAY_MS);
		expect(mid?.value).toBeCloseTo(150, 5);
		expect(mid?.stale).toBe(false);
	});

	it('renders in the past, which is the whole point of the delay', () => {
		const buf = buffer();
		// A realistic 20Hz stream. Anything sparser than TELEPORT_GAP_MS is
		// treated as a gap, not a cadence — see the teleport test below.
		for (let i = 0; i <= 10; i++) buf.push(0, 1000 + i * 50, i * 10);

		// Asking at the newest tick must NOT show the newest value: we deliberately
		// render INTERP_DELAY_MS behind so there is a sample on both sides.
		const got = buf.sample(0, 1500);
		expect(got?.value).toBeLessThan(100);
		expect(got?.value).toBeCloseTo(76, 0);
	});

	it('extrapolates briefly when the next sample is late', () => {
		const buf = buffer();
		buf.push(0, 1000, 0);
		buf.push(0, 1100, 100);
		const ahead = buf.sample(0, 1150 + INTERP_DELAY_MS);
		expect(ahead?.value).toBeGreaterThan(100);
		expect(ahead?.stale).toBe(false);
	});

	it('freezes rather than inventing a position once the gap is long', () => {
		const buf = buffer();
		buf.push(0, 1000, 0);
		buf.push(0, 1100, 100);
		const frozen = buf.sample(0, 1100 + INTERP_DELAY_MS + MAX_EXTRAPOLATE_MS + 50);
		expect(frozen?.value).toBe(100);
		expect(frozen?.stale).toBe(true);
	});

	it('teleports after a long gap instead of sliding across the map', () => {
		const buf = buffer();
		buf.push(0, 1000, 0);
		buf.push(0, 1100, 10);
		buf.push(0, 1100 + TELEPORT_GAP_MS + 1, 900);

		expect(buf.takeTeleport(0)).toBe(true);
		// The flag is read-and-clear so a renderer skips smoothing for one frame.
		expect(buf.takeTeleport(0)).toBe(false);
		expect(buf.sample(0, 5000)?.value).toBe(900);
	});

	it('ignores out-of-order and duplicate frames', () => {
		const buf = buffer();
		buf.push(0, 1000, 10);
		buf.push(0, 900, 999);
		buf.push(0, 1000, 888);
		expect(buf.sample(0, 1000 + INTERP_DELAY_MS)?.value).toBe(10);
	});

	it('keeps slots independent and forgets one on demand', () => {
		const buf = buffer();
		buf.push(0, 1000, 1);
		buf.push(1, 1000, 2);
		expect(buf.slots().sort()).toEqual([0, 1]);
		buf.drop(0);
		expect(buf.slots()).toEqual([1]);
		expect(buf.sample(0, 1000)).toBeNull();
	});

	it('bounds its memory under a long session', () => {
		const buf = buffer();
		for (let i = 0; i < 5000; i++) buf.push(0, 1000 + i * 50, i);
		expect(buf.bySlot.get(0)?.length).toBeLessThan(50);
	});
});

describe('lerpAngle', () => {
	it('takes the short way round across the pi boundary', () => {
		const from = 3.0;
		const to = -3.0;
		const mid = lerpAngle(from, to, 0.5);
		// The short path crosses pi; the long one would pass through zero.
		expect(Math.abs(mid)).toBeGreaterThan(3.0);
	});

	it('matches a plain lerp well away from the boundary', () => {
		expect(lerpAngle(0, 1, 0.5)).toBeCloseTo(0.5, 6);
	});
});
