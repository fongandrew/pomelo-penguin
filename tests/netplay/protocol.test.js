import { describe, expect, it } from 'vitest';

import {
	decode,
	decodeJson,
	encode,
	encodeJson,
	HEADER_BYTES,
	KIND,
	maxPayloadFor,
	PROTO_VERSION,
	restamp,
	toBytes,
} from '../../packages/netplay/src/protocol.js';

describe('envelope', () => {
	it('round-trips every header field', () => {
		const bytes = encode(
			{ kind: KIND.EVENT, slot: 3, flags: 1, seq: 4294967295, serverTick: 123456, order: 77 },
			Uint8Array.from([9, 8, 7]),
		);
		expect(bytes.length).toBe(HEADER_BYTES + 3);

		const env = decode(bytes);
		expect(env).not.toBeNull();
		expect(env?.kind).toBe(KIND.EVENT);
		expect(env?.slot).toBe(3);
		expect(env?.protoVersion).toBe(PROTO_VERSION);
		expect(env?.flags).toBe(1);
		expect(env?.seq).toBe(4294967295);
		expect(env?.serverTick).toBe(123456);
		expect(env?.order).toBe(77);
		expect([...(env?.payload ?? [])]).toEqual([9, 8, 7]);
	});

	it('handles an empty payload', () => {
		const env = decode(encode({ kind: KIND.PING }));
		expect(env?.payload.length).toBe(0);
	});

	it('rejects anything shorter than a header', () => {
		expect(decode(new Uint8Array(HEADER_BYTES - 1))).toBeNull();
		expect(decode(new Uint8Array(0))).toBeNull();
	});

	it('decodes from a raw ArrayBuffer, as a socket delivers it', () => {
		const bytes = encode({ kind: KIND.INPUT, slot: 2 }, Uint8Array.from([1]));
		const copy = bytes.slice();
		const env = decode(copy.buffer);
		expect(env?.kind).toBe(KIND.INPUT);
		expect(env?.slot).toBe(2);
	});

	it('decodes a view that does not start at byte 0', () => {
		// Node hands out pooled buffers, so byteOffset is routinely non-zero —
		// reading the header at the wrong origin is a classic way to lose a day.
		const framed = encode({ kind: KIND.EVENT, slot: 5, order: 9 }, Uint8Array.from([4]));
		const pool = new Uint8Array(framed.length + 8);
		pool.set(framed, 8);
		const view = pool.subarray(8);
		const env = decode(view);
		expect(env?.kind).toBe(KIND.EVENT);
		expect(env?.slot).toBe(5);
		expect(env?.order).toBe(9);
		expect([...(env?.payload ?? [])]).toEqual([4]);
	});
});

describe('restamp', () => {
	it('rewrites server-owned fields without touching the payload', () => {
		const body = Uint8Array.from([42, 43, 44]);
		const bytes = encode({ kind: KIND.EVENT, slot: 0, seq: 12 }, body);
		restamp(bytes, { slot: 6, serverTick: 999, order: 5 });

		const env = decode(bytes);
		expect(env?.slot).toBe(6);
		expect(env?.serverTick).toBe(999);
		expect(env?.order).toBe(5);
		expect(env?.seq).toBe(12);
		expect([...(env?.payload ?? [])]).toEqual([42, 43, 44]);
	});

	it('leaves fields alone when not asked', () => {
		const bytes = encode({ kind: KIND.INPUT, slot: 1, serverTick: 5, order: 2 });
		restamp(bytes, { slot: 4 });
		const env = decode(bytes);
		expect(env?.serverTick).toBe(5);
		expect(env?.order).toBe(2);
	});

	it('restamps a view at a non-zero offset', () => {
		const framed = encode({ kind: KIND.EVENT });
		const pool = new Uint8Array(framed.length + 4);
		pool.set(framed, 4);
		const view = pool.subarray(4);
		restamp(view, { serverTick: 7, order: 3 });
		const env = decode(view);
		expect(env?.serverTick).toBe(7);
		expect(env?.order).toBe(3);
	});
});

describe('json payloads', () => {
	it('round-trips', () => {
		const bytes = encodeJson({ kind: KIND.HELLO }, { gameId: 'x', n: 1 });
		const env = decode(bytes);
		expect(decodeJson(env?.payload ?? new Uint8Array(0))).toEqual({ gameId: 'x', n: 1 });
	});

	it('returns null for malformed json rather than throwing', () => {
		expect(decodeJson(Uint8Array.from([0x7b, 0x7b, 0x7b]))).toBeNull();
		expect(decodeJson(new Uint8Array(0))).toBeNull();
	});
});

describe('payload caps', () => {
	it('gives keyframes far more room than inputs', () => {
		expect(maxPayloadFor(KIND.KEYFRAME)).toBeGreaterThan(maxPayloadFor(KIND.INPUT));
	});

	it('falls back to a default for unlisted kinds', () => {
		expect(maxPayloadFor(KIND.PRESENCE)).toBeGreaterThan(0);
	});
});

describe('toBytes', () => {
	it('normalizes the shapes a runtime hands us', () => {
		const source = Uint8Array.from([1, 2, 3]);
		expect([...toBytes(source)]).toEqual([1, 2, 3]);
		expect([...toBytes(source.buffer)]).toEqual([1, 2, 3]);
		expect([...toBytes(new DataView(source.buffer))]).toEqual([1, 2, 3]);
	});
});
