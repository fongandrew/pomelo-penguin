import { describe, expect, it } from 'vitest';

import { Clock } from '../../packages/netplay/src/clock.js';

function harness(start = 10_000) {
	let t = start;
	const clock = new Clock({ now: () => t });
	return {
		clock,
		/** @param {number} ms */
		advance(ms) {
			t += ms;
		},
		now: () => t,
	};
}

describe('Clock', () => {
	it('is unsynced until the first pong', () => {
		const h = harness();
		expect(h.clock.synced).toBe(false);
	});

	it('adopts the first sample immediately rather than easing in from zero', () => {
		const h = harness();
		const sent = h.now();
		h.advance(100);
		// The server stamped tick 5000 about half an RTT ago.
		h.clock.sample(sent, 5000);
		expect(h.clock.synced).toBe(true);
		expect(h.clock.serverNow()).toBeCloseTo(5050, 0);
	});

	it('estimates the tick allowing for one-way latency', () => {
		const h = harness();
		const sent = h.now();
		h.advance(200);
		h.clock.sample(sent, 1000);
		// serverNow should be the stamped tick plus the ~100ms it took to reach us.
		expect(h.clock.serverNow()).toBeCloseTo(1100, 0);
	});

	it('prefers a fast round trip over a slow one', () => {
		const h = harness();
		let sent = h.now();
		h.advance(40);
		h.clock.sample(sent, 1000);
		const good = h.clock.offset;

		// A 2-second outlier — a phone waking up, or one bad cell handover.
		sent = h.now();
		h.advance(2000);
		h.clock.sample(sent, 3040);
		expect(h.clock.offset).toBe(good);
	});

	it('eases small corrections instead of snapping', () => {
		const h = harness();
		let sent = h.now();
		h.advance(40);
		h.clock.sample(sent, 1000);
		const before = h.clock.serverNow();

		sent = h.now();
		h.advance(40);
		h.clock.sample(sent, 1120);
		h.clock.step(0.016);
		const after = h.clock.serverNow();

		// Moved toward the new estimate, but nowhere near all the way.
		expect(after).toBeGreaterThan(before);
		expect(after - before).toBeLessThan(100);
	});

	it('takes a large correction at once', () => {
		const h = harness();
		let sent = h.now();
		h.advance(40);
		h.clock.sample(sent, 1000);

		// A rejoin after a long suspend: seconds of drift. Easing that in would
		// leave every remote entity wrong for the whole slew.
		sent = h.now();
		h.advance(40);
		h.clock.sample(sent, 30_000);
		h.clock.step(0.016);
		expect(h.clock.serverNow()).toBeCloseTo(30_020, -1);
	});

	it('never runs backwards across a normal correction', () => {
		const h = harness();
		let sent = h.now();
		h.advance(40);
		h.clock.sample(sent, 1000);

		let last = h.clock.serverNow();
		for (let i = 0; i < 50; i++) {
			h.advance(16);
			sent = h.now();
			h.advance(44);
			h.clock.sample(sent, 1000 + (i + 1) * 60 + (i % 3) * 5);
			h.clock.step(0.016);
			const next = h.clock.serverNow();
			expect(next).toBeGreaterThanOrEqual(last);
			last = next;
		}
	});

	it('reports a median rtt for the HUD', () => {
		const h = harness();
		for (const rtt of [50, 60, 400, 55, 58]) {
			const sent = h.now();
			h.advance(rtt);
			h.clock.sample(sent, 1000);
		}
		expect(h.clock.rtt).toBeGreaterThan(40);
		expect(h.clock.rtt).toBeLessThan(100);
	});
});
