#!/usr/bin/env node
/**
 * End-to-end smoke against the real Cloudflare runtime.
 *
 * Boots `wrangler dev` (workerd, locally, no account and no network), drives
 * two WebSocket clients through a room, and asserts the behaviours that only
 * the Durable Object adapter can get wrong: room creation and code routing,
 * socket attachment surviving a round trip, event ordering, catch-up on join,
 * and the auto-responded keepalive.
 *
 * Kept out of `npm run test` because booting workerd costs ~15s. Run it with
 * `npm run test:do` after touching anything under server/src/.
 */

import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

import WebSocket from 'ws';

import {
	decode,
	decodeJson,
	encode,
	encodeJson,
	KIND,
	PROTO_VERSION,
} from '../packages/netplay/src/protocol.js';

/**
 * Ask the OS for a free port rather than hard-coding one. A workerd left behind
 * by an interrupted run would otherwise fail the next run with EADDRINUSE, which
 * reads like a real failure and isn't.
 *
 * @returns {Promise<number>}
 */
function freePort() {
	return new Promise((resolve, reject) => {
		const probe = createServer();
		probe.on('error', reject);
		probe.listen(0, '127.0.0.1', () => {
			const address = probe.address();
			const port = typeof address === 'object' && address ? address.port : 0;
			probe.close(() => resolve(port));
		});
	});
}

const PORT = Number(process.env['SMOKE_PORT'] ?? (await freePort()));
const BASE = `http://127.0.0.1:${PORT}`;
const BOOT_TIMEOUT_MS = 90_000;

let failures = 0;

/**
 * @param {string} label
 * @param {boolean} ok
 * @param {unknown} [detail]
 */
function check(label, ok, detail) {
	if (ok) {
		console.log(`  ok   ${label}`);
	} else {
		failures++;
		console.error(
			`  FAIL ${label}${detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`,
		);
	}
}

/** @param {string} label @param {unknown} a @param {unknown} b */
function eq(label, a, b) {
	check(label, JSON.stringify(a) === JSON.stringify(b), { got: a, want: b });
}

class Client {
	/** @param {string} code */
	constructor(code) {
		this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?game=smoke&room=${code}`, {
			headers: { origin: 'http://localhost:3000' },
		});
		/** @type {import('../packages/netplay/src/protocol.js').Envelope[]} */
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
		return new Promise((resolve, reject) => {
			this.ws.once('open', resolve);
			this.ws.once('error', reject);
		});
	}

	/** @param {string} name @param {string} [token] */
	hello(name, token) {
		this.ws.send(
			encodeJson(
				{ kind: KIND.HELLO },
				{
					gameId: 'smoke',
					buildId: 'build-1',
					protoVersion: PROTO_VERSION,
					name,
					...(token === undefined ? {} : { token }),
				},
			),
		);
	}

	/** @param {number} kind @param {Uint8Array} [payload] */
	send(kind, payload) {
		this.ws.send(encode({ kind }, payload));
	}

	/** @param {number} kind @param {number} [count] */
	async waitFor(kind, count = 1) {
		const deadline = Date.now() + 5000;
		for (;;) {
			const hits = this.received.filter((e) => e.kind === kind);
			if (hits.length >= count) return hits[count - 1];
			if (Date.now() > deadline) {
				throw new Error(
					`timeout waiting for kind ${kind}; saw [${this.received.map((e) => e.kind).join(', ')}]`,
				);
			}
			await sleep(10);
		}
	}

	close() {
		this.ws.close();
	}
}

async function waitForBoot() {
	const deadline = Date.now() + BOOT_TIMEOUT_MS;
	while (Date.now() < deadline) {
		try {
			const res = await fetch(`${BASE}/health`);
			if (res.ok) return;
		} catch {
			// not up yet
		}
		await sleep(500);
	}
	throw new Error(`wrangler dev did not come up on ${BASE} within ${BOOT_TIMEOUT_MS}ms`);
}

const wrangler = spawn(
	'npx',
	[
		'wrangler',
		'dev',
		'--config',
		'server/wrangler.jsonc',
		'--port',
		String(PORT),
		'--ip',
		'127.0.0.1',
		// Reap empty rooms after 1.5s instead of 30 minutes, so the reap check
		// below can watch one happen.
		'--var',
		'IDLE_REAP_MS:1500',
	],
	{ stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CLOUDFLARE_API_TOKEN: '' } },
);

/** @type {string[]} */
const wranglerLog = [];
wrangler.stdout?.on('data', (d) => wranglerLog.push(String(d)));
wrangler.stderr?.on('data', (d) => wranglerLog.push(String(d)));

try {
	console.log(`booting workerd on ${BASE} ...`);
	await waitForBoot();
	console.log('durable object smoke:');

	const health = await (await fetch(`${BASE}/health`)).json();
	eq('health reports the DO adapter', health.adapter, 'durable-object');

	const created = await fetch(`${BASE}/rooms`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
		body: JSON.stringify({ gameId: 'smoke', buildId: 'build-1', mode: 'realtime' }),
	});
	const room = await created.json();
	check(
		'room created with a join code',
		typeof room.code === 'string' && room.code.length === 4,
		room,
	);
	check('room carries a seed', Number.isInteger(room.seed), room);

	const forbidden = await fetch(`${BASE}/rooms`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
		body: JSON.stringify({ gameId: 'smoke', buildId: 'build-1' }),
	});
	eq('a stranger origin is refused', forbidden.status, 403);

	// idFromName auto-vivifies, so this is the case that would otherwise put a
	// kid alone in a ghost room.
	const ghost = new Client('ZZZZ');
	let ghostRejected = false;
	await ghost.open().catch(() => {
		ghostRejected = true;
	});
	check('an unknown join code is refused', ghostRejected);

	const a = new Client(room.code);
	const b = new Client(room.code);
	await Promise.all([a.open(), b.open()]);

	a.hello('Ada');
	const welcomeA = decodeJson((await a.waitFor(KIND.WELCOME)).payload);
	b.hello('Bo');
	const welcomeB = decodeJson((await b.waitFor(KIND.WELCOME)).payload);
	eq('slots are assigned in order', [welcomeA.slot, welcomeB.slot], [0, 1]);
	eq('both clients get the same seed', welcomeA.seed, welcomeB.seed);
	eq('the seed matches the one handed out at creation', welcomeA.seed, room.seed);

	a.send(KIND.SNAPSHOT, Uint8Array.from([1, 2, 3]));
	const snap = await b.waitFor(KIND.SNAPSHOT);
	eq('owned state reaches the peer intact', [...snap.payload], [1, 2, 3]);
	eq('the server stamps the true sender slot', snap.slot, 0);

	a.send(KIND.EVENT, Uint8Array.from([10]));
	b.send(KIND.EVENT, Uint8Array.from([20]));
	const aOrders = [
		(await a.waitFor(KIND.EVENT, 1)).order,
		(await a.waitFor(KIND.EVENT, 2)).order,
	];
	const bOrders = [
		(await b.waitFor(KIND.EVENT, 1)).order,
		(await b.waitFor(KIND.EVENT, 2)).order,
	];
	eq('contested events get a total order', aOrders, [1, 2]);
	eq('both clients agree on that order', aOrders, bOrders);

	a.ws.send('p');
	await sleep(300);
	eq('the keepalive is auto-responded', a.text, ['o']);

	a.send(KIND.KEYFRAME, Uint8Array.from([7, 7, 7]));
	await sleep(200);
	const late = new Client(room.code);
	await late.open();
	late.hello('Late');
	await late.waitFor(KIND.RESUME);
	eq(
		'a late joiner is caught up: welcome, keyframe, peers, resume',
		late.received.map((e) => e.kind),
		[KIND.WELCOME, KIND.KEYFRAME, KIND.SNAPSHOT, KIND.RESUME],
	);

	// The attachment is what carries slot identity across an eviction, so a
	// rejoin proves it round-tripped through serializeAttachment.
	const token = welcomeA.token;
	a.close();
	await sleep(200);
	const back = new Client(room.code);
	await back.open();
	back.hello('Ada', token);
	const again = decodeJson((await back.waitFor(KIND.WELCOME)).payload);
	eq('a rejoin by token restores the same slot', again.slot, welcomeA.slot);

	// Flooding gets the socket closed, whether the frames are binary or stray text
	// (text skips the protocol entirely, but still wakes the object).
	for (const [label, frame] of /** @type {const} */ ([
		['binary', encode({ kind: KIND.INPUT }, Uint8Array.from([1]))],
		['text', 'x'],
	])) {
		const flooder = new Client(room.code);
		await flooder.open();
		const closed = new Promise((resolve) => flooder.ws.once('close', resolve));
		for (let i = 0; i < 700; i++) flooder.ws.send(frame);
		eq(
			`a ${label} flood is hung up on`,
			await Promise.race([closed, sleep(5000, 'still open')]),
			1008,
		);
	}
	// The flooders never said hello, so they had no slot. Their errors must not
	// have gone to the players.
	eq(
		"a stranger's errors don't reach the players",
		[b, late, back].flatMap((c) => c.received).filter((e) => e.kind === KIND.ERROR).length,
		0,
	);
	b.send(KIND.SNAPSHOT, Uint8Array.from([9]));
	eq('the room survives the flood', [...(await back.waitFor(KIND.SNAPSHOT)).payload], [9]);

	b.close();
	late.close();
	back.close();
	await sleep(100);

	// An abandoned room must delete itself. Timeline with IDLE_REAP_MS=1500:
	// the creation alarm fires at +5s and records the room as idle, the next one
	// is scheduled straight for idle+1.5s and reaps. After that the code must be
	// refused like any unknown code — including if the runtime kept the object
	// warm, which is the in-memory resurrection case.
	const abandoned = await (
		await fetch(`${BASE}/rooms`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
			body: JSON.stringify({ gameId: 'smoke', buildId: 'build-1' }),
		})
	).json();
	await sleep(9000);
	const ghostOfAbandoned = new Client(abandoned.code);
	let reaped = false;
	await ghostOfAbandoned.open().catch(() => {
		reaped = true;
	});
	check('an abandoned room deletes itself and its code stops working', reaped);
	if (!reaped) ghostOfAbandoned.close();

	// Last, because it spends this client's whole budget.
	/** @type {number[]} */
	const createStatuses = [];
	for (let i = 0; i < 25; i++) {
		const res = await fetch(`${BASE}/rooms`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
			body: JSON.stringify({ gameId: 'smoke', buildId: 'build-1' }),
		});
		createStatuses.push(res.status);
	}
	eq('room creation is rate limited', [createStatuses[0], createStatuses.at(-1)], [200, 429]);

	/** @type {number[]} */
	const joinStatuses = [];
	for (let i = 0; i < 130; i++) {
		const res = await fetch(`${BASE}/ws?game=smoke&room=ZZZZ`, {
			headers: { origin: 'http://localhost:3000' },
		});
		joinStatuses.push(res.status);
	}
	eq('join attempts are rate limited', joinStatuses.at(-1), 429);
} catch (err) {
	failures++;
	console.error('smoke failed:', err instanceof Error ? err.message : err);
	console.error('--- wrangler output ---');
	console.error(wranglerLog.join('').slice(-4000));
} finally {
	wrangler.kill('SIGTERM');
	await sleep(300);
	wrangler.kill('SIGKILL');
}

if (failures > 0) {
	console.error(`\n${failures} check(s) failed`);
	process.exit(1);
}
console.log('\nall durable object checks passed');
process.exit(0);
