// @vitest-environment node
/**
 * The protocol over real sockets. Everything else in tests/netplay/ drives the
 * core directly; this is the one that would catch a framing bug that only shows
 * up once a real WebSocket implementation is in the path — pooled buffers,
 * fragmentation, text-vs-binary confusion.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';

import {
	decode,
	decodeJson,
	encode,
	encodeJson,
	KIND,
	PROTO_VERSION,
} from '../../packages/netplay/src/protocol.js';
import { startServer } from '../../server/dev/node-server.js';

/** @typedef {import('../../packages/netplay/src/protocol.js').Envelope} Envelope */

/** @type {any} */
let server;

beforeAll(async () => {
	server = await startServer({ port: 0 });
});

afterAll(async () => {
	await server?.close();
});

/**
 * @param {object} [opts]
 * @param {string} [opts.gameId]
 * @param {string} [opts.buildId]
 * @param {string} [opts.mode]
 * @returns {Promise<any>}
 */
async function createRoom(opts = {}) {
	const res = await fetch(`${server.url}/rooms`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			gameId: opts.gameId ?? 'itest',
			buildId: opts.buildId ?? 'build-1',
			mode: opts.mode ?? 'realtime',
		}),
	});
	expect(res.status).toBe(200);
	return res.json();
}

/**
 * A connected client that records every envelope it receives, so tests can
 * await a specific kind without racing the socket.
 */
class Client {
	/**
	 * @param {string} code
	 * @param {string} [gameId]
	 */
	constructor(code, gameId = 'itest') {
		this.ws = new WebSocket(
			`${server.url.replace('http', 'ws')}/ws?game=${gameId}&room=${code}`,
		);
		this.ws.binaryType = 'arraybuffer';
		/** @type {Envelope[]} */
		this.received = [];
		/** @type {string[]} */
		this.text = [];
		this.ws.on('message', (data, isBinary) => {
			if (!isBinary) {
				this.text.push(String(data));
				return;
			}
			const env = decode(new Uint8Array(/** @type {Buffer} */ (data)));
			if (env) this.received.push(env);
		});
	}

	open() {
		if (this.ws.readyState === WebSocket.OPEN) return Promise.resolve();
		return new Promise((resolve, reject) => {
			this.ws.once('open', () => resolve(undefined));
			this.ws.once('error', reject);
		});
	}

	/**
	 * @param {object} [opts]
	 * @param {string} [opts.name]
	 * @param {string} [opts.token]
	 * @param {string} [opts.buildId]
	 */
	hello(opts = {}) {
		this.ws.send(
			encodeJson(
				{ kind: KIND.HELLO },
				{
					gameId: 'itest',
					buildId: opts.buildId ?? 'build-1',
					protoVersion: PROTO_VERSION,
					name: opts.name ?? 'Kid',
					...(opts.token === undefined ? {} : { token: opts.token }),
				},
			),
		);
	}

	/**
	 * @param {import('../../packages/netplay/src/protocol.js').HeaderInit} header
	 * @param {Uint8Array} [payload]
	 */
	send(header, payload) {
		this.ws.send(encode(header, payload));
	}

	/**
	 * @param {number} kind
	 * @param {number} [count]
	 * @returns {Promise<Envelope>}
	 */
	async waitFor(kind, count = 1) {
		const deadline = Date.now() + 2000;
		for (;;) {
			const hits = this.received.filter((e) => e.kind === kind);
			if (hits.length >= count) {
				const hit = hits[count - 1];
				if (hit) return hit;
			}
			if (Date.now() > deadline) {
				throw new Error(
					`timed out waiting for kind ${kind} (#${count}); saw [${this.received
						.map((e) => e.kind)
						.join(', ')}]`,
				);
			}
			await new Promise((r) => setTimeout(r, 5));
		}
	}

	close() {
		this.ws.close();
	}
}

describe('node adapter over real sockets', () => {
	it('serves health', async () => {
		const res = await fetch(`${server.url}/health`);
		expect(await res.json()).toMatchObject({ ok: true, adapter: 'node' });
	});

	it('refuses a websocket for an unknown room code', async () => {
		const client = new Client('ZZZZ');
		await expect(client.open()).rejects.toThrow();
	});

	it('requires gameId and buildId to create a room', async () => {
		const res = await fetch(`${server.url}/rooms`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ gameId: 'itest' }),
		});
		expect(res.status).toBe(400);
	});

	it('relays owned state between two real clients', async () => {
		const { code } = await createRoom();
		const a = new Client(code);
		const b = new Client(code);
		await Promise.all([a.open(), b.open()]);

		a.hello({ name: 'Ada' });
		const welcomeA = decodeJson((await a.waitFor(KIND.WELCOME)).payload);
		b.hello({ name: 'Bo' });
		const welcomeB = decodeJson((await b.waitFor(KIND.WELCOME)).payload);

		expect(welcomeA.slot).toBe(0);
		expect(welcomeB.slot).toBe(1);
		expect(welcomeA.seed).toBe(welcomeB.seed);

		a.send({ kind: KIND.SNAPSHOT }, Uint8Array.from([1, 2, 3]));
		const got = await b.waitFor(KIND.SNAPSHOT);
		expect(got.slot).toBe(0);
		expect([...got.payload]).toEqual([1, 2, 3]);

		// The sender must not receive its own owned state back.
		expect(a.received.filter((e) => e.kind === KIND.SNAPSHOT)).toHaveLength(0);

		a.close();
		b.close();
	});

	it('gives both clients the same event order for a contested grab', async () => {
		const { code } = await createRoom();
		const a = new Client(code);
		const b = new Client(code);
		await Promise.all([a.open(), b.open()]);
		a.hello({ name: 'Ada' });
		await a.waitFor(KIND.WELCOME);
		b.hello({ name: 'Bo' });
		await b.waitFor(KIND.WELCOME);

		a.send({ kind: KIND.EVENT }, Uint8Array.from([10]));
		b.send({ kind: KIND.EVENT }, Uint8Array.from([20]));

		const aFirst = await a.waitFor(KIND.EVENT, 1);
		const aSecond = await a.waitFor(KIND.EVENT, 2);
		const bFirst = await b.waitFor(KIND.EVENT, 1);
		const bSecond = await b.waitFor(KIND.EVENT, 2);

		// Same total order on both clients — that is the whole contract.
		expect([aFirst.order, aSecond.order]).toEqual([1, 2]);
		expect([bFirst.order, bSecond.order]).toEqual([1, 2]);
		expect(aFirst.slot).toBe(bFirst.slot);
		expect([...aFirst.payload]).toEqual([...bFirst.payload]);

		a.close();
		b.close();
	});

	it('answers the text keepalive without disturbing the binary stream', async () => {
		const { code } = await createRoom();
		const a = new Client(code);
		await a.open();
		a.hello();
		await a.waitFor(KIND.WELCOME);

		a.ws.send('p');
		const deadline = Date.now() + 1000;
		while (a.text.length === 0 && Date.now() < deadline) {
			await new Promise((r) => setTimeout(r, 5));
		}
		expect(a.text).toEqual(['o']);
		a.close();
	});

	it('round-trips a ping for clock sync', async () => {
		const { code } = await createRoom();
		const a = new Client(code);
		await a.open();
		a.hello();
		await a.waitFor(KIND.WELCOME);

		const stamp = new Uint8Array(4);
		new DataView(stamp.buffer).setUint32(0, 0xabcdef, true);
		a.send({ kind: KIND.PING, seq: 3 }, stamp);

		const pong = await a.waitFor(KIND.PONG);
		expect(pong.seq).toBe(3);
		expect(new DataView(pong.payload.buffer, pong.payload.byteOffset).getUint32(0, true)).toBe(
			0xabcdef,
		);
		a.close();
	});

	it('catches a late joiner up and announces them', async () => {
		const { code } = await createRoom();
		const a = new Client(code);
		await a.open();
		a.hello({ name: 'Ada' });
		await a.waitFor(KIND.WELCOME);
		a.send({ kind: KIND.KEYFRAME }, Uint8Array.from([9, 9]));
		a.send({ kind: KIND.EVENT }, Uint8Array.from([5]));
		await a.waitFor(KIND.EVENT);

		const late = new Client(code);
		await late.open();
		late.hello({ name: 'Late' });
		await late.waitFor(KIND.RESUME);

		const kinds = late.received.map((e) => e.kind);
		expect(kinds).toEqual([KIND.WELCOME, KIND.KEYFRAME, KIND.EVENT, KIND.RESUME]);
		expect(decodeJson(late.received[3]?.payload ?? new Uint8Array(0))).toMatchObject({
			keyframe: true,
			events: 1,
		});

		const presence = await a.waitFor(KIND.PRESENCE);
		expect(decodeJson(presence.payload)).toMatchObject({ state: 'join', name: 'Late' });

		a.close();
		late.close();
	});

	it('holds a slot across a real disconnect and reconnect', async () => {
		const { code } = await createRoom();
		const a = new Client(code);
		await a.open();
		a.hello({ name: 'Ada' });
		const welcome = decodeJson((await a.waitFor(KIND.WELCOME)).payload);
		a.close();
		await new Promise((r) => setTimeout(r, 50));

		const back = new Client(code);
		await back.open();
		back.hello({ name: 'Ada', token: welcome.token });
		const again = decodeJson((await back.waitFor(KIND.WELCOME)).payload);
		expect(again.slot).toBe(welcome.slot);
		back.close();
	});

	it('reaps a socket that dies without ever sending a close frame', async () => {
		// The tunnel case. `ws.terminate()` on the client rips the TCP connection
		// away with no close handshake, which is what a phone losing signal looks
		// like from the server's side. Without server-side liveness detection the
		// player would stay "connected" until TCP gave up, minutes later.
		const { code } = await createRoom();
		const a = new Client(code);
		const b = new Client(code);
		await Promise.all([a.open(), b.open()]);
		a.hello({ name: 'Ada' });
		await a.waitFor(KIND.WELCOME);
		b.hello({ name: 'Bo' });
		await b.waitFor(KIND.WELCOME);

		// Rooms are keyed `gameId:code`; earlier tests left theirs in the map.
		const room = server.rooms.get(`itest:${code}`);
		expect(room.conns.size).toBe(2);

		b.ws.terminate();
		// Backdate only B's server-side socket so the sweeper treats it as silent
		// immediately, instead of making the suite wait out LIVENESS_MS. Find it
		// by slot: the client-side handles here are never the server's sockets.
		for (const [ws, conn] of room.conns) {
			if (conn.slot === 1) room.lastSeen.set(ws, Date.now() - 60_000);
		}
		room.reapSilent();

		const presence = await a.waitFor(KIND.PRESENCE, 2);
		expect(decodeJson(presence.payload)).toMatchObject({ state: 'leave', slot: 1 });
		expect(room.core.players.get(1)?.connected).toBe(false);
		a.close();
	});

	it('tells the other player when someone drops', async () => {
		const { code } = await createRoom();
		const a = new Client(code);
		const b = new Client(code);
		await Promise.all([a.open(), b.open()]);
		a.hello({ name: 'Ada' });
		await a.waitFor(KIND.WELCOME);
		b.hello({ name: 'Bo' });
		await b.waitFor(KIND.WELCOME);

		b.close();
		const presence = await a.waitFor(KIND.PRESENCE, 2);
		expect(decodeJson(presence.payload)).toMatchObject({ state: 'leave', slot: 1 });
		a.close();
	});
});
