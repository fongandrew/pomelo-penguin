import { describe, expect, it } from 'vitest';

import { clamp, Reader, Writer } from '../../packages/netplay/src/pack.js';

describe('Writer / Reader', () => {
	it('round-trips every fixed-width type', () => {
		const bytes = new Writer()
			.u8(255)
			.i8(-128)
			.u16(65535)
			.i16(-32768)
			.u32(4294967295)
			.f32(0.5)
			.str('hé')
			.done();

		const r = new Reader(bytes);
		expect(r.u8()).toBe(255);
		expect(r.i8()).toBe(-128);
		expect(r.u16()).toBe(65535);
		expect(r.i16()).toBe(-32768);
		expect(r.u32()).toBe(4294967295);
		expect(r.f32()).toBe(0.5);
		expect(r.str()).toBe('hé');
		expect(r.more).toBe(false);
	});

	it('grows past its initial capacity', () => {
		const w = new Writer(4);
		for (let i = 0; i < 500; i++) w.u32(i);
		const r = new Reader(w.done());
		for (let i = 0; i < 500; i++) expect(r.u32()).toBe(i);
	});

	it('reads back a payload that sits at a non-zero offset', () => {
		// Exactly what a decoded envelope hands a game: a subarray of a bigger
		// buffer. A Reader that ignored byteOffset would read the header instead.
		const body = new Writer().u16(4242).done();
		const pool = new Uint8Array(body.length + 16);
		pool.set(body, 16);
		expect(new Reader(pool.subarray(16)).u16()).toBe(4242);
	});
});

describe('quantization', () => {
	it('keeps a position accurate to well under a pixel', () => {
		const w = new Writer();
		const values = [0, 1, 123.456, 1999.99, 1000];
		for (const v of values) w.q16(v, 0, 2000);

		const r = new Reader(w.done());
		for (const v of values) expect(r.q16(0, 2000)).toBeCloseTo(v, 1);
	});

	it('clamps rather than wraps out-of-range values', () => {
		// A wrapped value teleports a car to the far side of the track; a clamped
		// one just pins it at the edge, which is survivable.
		const bytes = new Writer().q16(-500, 0, 100).q16(9999, 0, 100).done();
		const r = new Reader(bytes);
		expect(r.q16(0, 100)).toBe(0);
		expect(r.q16(0, 100)).toBe(100);
	});

	it('survives a zero-width range without producing NaN', () => {
		const r = new Reader(new Writer().q16(5, 5, 5).done());
		expect(Number.isNaN(r.q16(5, 5))).toBe(false);
	});

	it('costs half of what a float32 does', () => {
		expect(new Writer().q16(1, 0, 2).done().length).toBe(2);
		expect(new Writer().f32(1).done().length).toBe(4);
	});
});

describe('clamp', () => {
	it('bounds on both sides', () => {
		expect(clamp(-1, 0, 10)).toBe(0);
		expect(clamp(11, 0, 10)).toBe(10);
		expect(clamp(5, 0, 10)).toBe(5);
	});
});
