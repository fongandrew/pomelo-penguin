import { describe, expect, it } from 'vitest';

import {
	ERR,
	GRACE_MS,
	MAX_EVENT_LOG,
	RATE_KICK_MESSAGES,
	RATE_MAX_MESSAGES,
	RATE_MAX_STRIKES,
	RoomCore,
	TO_ALL,
	TO_OTHERS,
	TO_SENDER,
} from '../../packages/netplay/src/core.js';
import { decodeJson, encode, KIND, MAX_SLOT } from '../../packages/netplay/src/protocol.js';
import {
	allOfKind,
	decoded,
	fakeClock,
	firstOfKind,
	join,
	makeConn,
	makeRoom,
	payload,
	requireKind,
} from './helpers.js';

/**
 * @param {import('../../packages/netplay/src/core.js').Action[]} actions
 * @returns {any}
 */
function errorPayload(actions) {
	const env = firstOfKind(actions, KIND.ERROR);
	return env ? decodeJson(env.payload) : null;
}

describe('room creation', () => {
	it('refuses a join before the room is initialized', () => {
		// idFromName auto-vivifies a Durable Object for any name, so a typo'd join
		// code would otherwise land a kid in a silent, empty ghost room.
		const room = new RoomCore();
		const actions = join(room, makeConn());
		expect(errorPayload(actions).code).toBe(ERR.NO_ROOM);
	});

	it('reports uninitialized rooms', () => {
		expect(new RoomCore().initialized).toBe(false);
		expect(makeRoom().initialized).toBe(true);
	});
});

describe('joining', () => {
	it('assigns slots from zero upward and welcomes with the room seed', () => {
		const room = makeRoom();
		const a = makeConn();
		const b = makeConn();

		const welcomeA = decodeJson(
			requireKind(join(room, a, { name: 'Ada' }), KIND.WELCOME).payload,
		);
		const welcomeB = decodeJson(
			requireKind(join(room, b, { name: 'Bo' }), KIND.WELCOME).payload,
		);

		expect(welcomeA.slot).toBe(0);
		expect(welcomeB.slot).toBe(1);
		expect(welcomeA.seed).toBe(12345);
		expect(welcomeB.seed).toBe(welcomeA.seed);
		expect(welcomeA.mode).toBe('realtime');
		expect(a.slot).toBe(0);
		expect(b.slot).toBe(1);
	});

	it('lists existing players to a joiner and announces them to the others', () => {
		const room = makeRoom();
		join(room, makeConn(), { name: 'Ada' });
		const actions = join(room, makeConn(), { name: 'Bo' });

		const welcome = decodeJson(requireKind(actions, KIND.WELCOME).payload);
		expect(welcome.players.map((/** @type {any} */ p) => p.name)).toEqual(['Ada', 'Bo']);

		const presence = decoded(actions).find((d) => d.env.kind === KIND.PRESENCE);
		expect(presence?.to).toBe(TO_OTHERS);
		expect(decodeJson(presence?.env.payload ?? new Uint8Array(0))).toMatchObject({
			slot: 1,
			state: 'join',
			name: 'Bo',
		});
	});

	it('rejects a ninth player', () => {
		const room = makeRoom();
		for (let i = 0; i <= MAX_SLOT; i++) join(room, makeConn(), { name: `P${i}` });
		expect(errorPayload(join(room, makeConn(), { name: 'Late' })).code).toBe(ERR.FULL);
	});

	it('rejects a mismatched protocol version', () => {
		const room = makeRoom();
		expect(errorPayload(join(room, makeConn(), { protoVersion: 99 })).code).toBe(ERR.VERSION);
	});

	it('rejects a join aimed at a different game', () => {
		const room = makeRoom();
		expect(errorPayload(join(room, makeConn(), { gameId: 'other' })).code).toBe(ERR.NO_ROOM);
	});

	it('refuses any message before hello', () => {
		const room = makeRoom();
		const conn = makeConn();
		const actions = room.handle(conn, encode({ kind: KIND.INPUT }, payload([1])));
		expect(errorPayload(actions).code).toBe(ERR.PROTOCOL);
	});

	it('rejects a frame too short to be an envelope', () => {
		const room = makeRoom();
		expect(errorPayload(room.handle(makeConn(), new Uint8Array(4))).code).toBe(ERR.PROTOCOL);
	});
});

describe('build pinning', () => {
	it('re-pins in the lobby and tells everyone to reload', () => {
		const room = makeRoom({ buildId: 'old' });
		join(room, makeConn(), { buildId: 'old' });
		const actions = join(room, makeConn(), { buildId: 'new' });

		const err = decoded(actions).find((d) => d.env.kind === KIND.ERROR);
		expect(err?.to).toBe(TO_ALL);
		expect(decodeJson(err?.env.payload ?? new Uint8Array(0))).toEqual({
			code: ERR.VERSION,
			expected: 'new',
		});
		expect(room.init?.buildId).toBe('new');
		// The mismatched joiner still gets in — it is the one on the new build.
		expect(firstOfKind(actions, KIND.WELCOME)).toBeDefined();
	});

	it('freezes the pin once play starts and refuses the mismatch', () => {
		const room = makeRoom({ buildId: 'old' });
		const host = makeConn();
		join(room, host, { buildId: 'old' });
		room.handle(
			host,
			encode({ kind: KIND.CONTROL }, new TextEncoder().encode('{"type":"start"}')),
		);

		const actions = join(room, makeConn(), { buildId: 'new' });
		expect(errorPayload(actions)).toEqual({ code: ERR.VERSION, expected: 'old' });
		expect(room.init?.buildId).toBe('old');
		expect(firstOfKind(actions, KIND.WELCOME)).toBeUndefined();
	});
});

describe('relaying', () => {
	it('forwards input to the others, stamped with the true sender slot', () => {
		const room = makeRoom();
		join(room, makeConn());
		const b = makeConn();
		join(room, b);

		// A client claiming slot 0 must not be able to drive somebody else's car.
		const actions = room.handle(b, encode({ kind: KIND.INPUT, slot: 0 }, payload([7, 7])));
		expect(actions).toHaveLength(1);
		expect(actions[0]?.to).toBe(TO_OTHERS);
		expect(actions[0]?.latest).toBe(true);

		const env = decoded(actions)[0]?.env;
		expect(env?.slot).toBe(1);
		expect([...(env?.payload ?? [])]).toEqual([7, 7]);
	});

	it('passes opaque game bytes through byte for byte', () => {
		const room = makeRoom();
		const a = makeConn();
		join(room, a);
		const body = payload([0, 255, 128, 1, 2, 3, 4, 5]);
		const env = decoded(room.handle(a, encode({ kind: KIND.SNAPSHOT }, body)))[0]?.env;
		expect([...(env?.payload ?? [])]).toEqual([...body]);
	});

	it('marks input and snapshot as droppable, events as not', () => {
		const room = makeRoom();
		const a = makeConn();
		join(room, a);
		expect(room.handle(a, encode({ kind: KIND.INPUT }))[0]?.latest).toBe(true);
		expect(room.handle(a, encode({ kind: KIND.SNAPSHOT }))[0]?.latest).toBe(true);
		expect(room.handle(a, encode({ kind: KIND.EVENT }))[0]?.latest).toBe(false);
	});

	it('answers a ping with the client stamp echoed back', () => {
		const clock = fakeClock();
		const room = makeRoom({ now: clock.now });
		const a = makeConn();
		join(room, a);
		clock.advance(4200);

		const actions = room.handle(a, encode({ kind: KIND.PING, seq: 5 }, payload([1, 2, 3, 4])));
		const env = decoded(actions)[0]?.env;
		expect(env?.kind).toBe(KIND.PONG);
		expect(env?.seq).toBe(5);
		expect(env?.serverTick).toBe(4200);
		expect([...(env?.payload ?? [])]).toEqual([1, 2, 3, 4]);
	});
});

describe('contested events', () => {
	it('assigns a total order and broadcasts to everyone including the sender', () => {
		const room = makeRoom();
		const a = makeConn();
		const b = makeConn();
		join(room, a);
		join(room, b);

		const first = room.handle(a, encode({ kind: KIND.EVENT }, payload([1])));
		const second = room.handle(b, encode({ kind: KIND.EVENT }, payload([2])));

		expect(first[0]?.to).toBe(TO_ALL);
		expect(decoded(first)[0]?.env.order).toBe(1);
		expect(decoded(second)[0]?.env.order).toBe(2);
	});

	it('orders a simultaneous grab deterministically, first arrival winning', () => {
		const room = makeRoom();
		const a = makeConn();
		const b = makeConn();
		join(room, a);
		join(room, b);

		const orders = [
			decoded(room.handle(b, encode({ kind: KIND.EVENT }, payload([9]))))[0]?.env,
			decoded(room.handle(a, encode({ kind: KIND.EVENT }, payload([9]))))[0]?.env,
		];
		expect(orders[0]?.slot).toBe(1);
		expect(orders[0]?.order).toBe(1);
		expect(orders[1]?.slot).toBe(0);
		expect(orders[1]?.order).toBe(2);
	});

	it('asks for a keyframe once the log overflows, and keeps the cap', () => {
		// The clock has to move: filling a 256-entry log in one instant would trip
		// the rate limiter long before the log cap, which is the correct behaviour
		// but not what this test is about.
		const clock = fakeClock();
		const room = makeRoom({ now: clock.now });
		const a = makeConn(clock.now());
		join(room, a);

		for (let i = 0; i < MAX_EVENT_LOG; i++) {
			clock.advance(50);
			expect(room.handle(a, encode({ kind: KIND.EVENT }, payload([i & 0xff])))).toHaveLength(
				1,
			);
		}
		clock.advance(50);
		const overflow = room.handle(a, encode({ kind: KIND.EVENT }, payload([0])));
		expect(room.events.length).toBe(MAX_EVENT_LOG);
		expect(room.logTruncated).toBe(true);

		const control = allOfKind(overflow, KIND.CONTROL);
		expect(decodeJson(control[0]?.payload ?? new Uint8Array(0))).toEqual({
			type: 'need_keyframe',
		});
	});

	it('clears the log when a keyframe lands, and does not relay it', () => {
		const room = makeRoom();
		const a = makeConn();
		join(room, a);
		room.handle(a, encode({ kind: KIND.EVENT }, payload([1])));
		expect(room.events).toHaveLength(1);

		expect(room.handle(a, encode({ kind: KIND.KEYFRAME }, payload([42])))).toEqual([]);
		expect(room.events).toHaveLength(0);
		expect(room.keyframe).not.toBeNull();
	});
});

describe('rejoining', () => {
	it('returns the same slot for a matching token', () => {
		const room = makeRoom();
		const first = makeConn();
		const welcome = decodeJson(
			requireKind(join(room, first, { name: 'Ada' }), KIND.WELCOME).payload,
		);
		room.disconnect(first);

		const again = makeConn();
		const back = decodeJson(
			requireKind(join(room, again, { name: 'Ada', token: welcome.token }), KIND.WELCOME)
				.payload,
		);
		expect(back.slot).toBe(welcome.slot);
		expect(room.players.size).toBe(1);
	});

	it('gives a fresh slot when the token is unknown', () => {
		const room = makeRoom();
		join(room, makeConn());
		const welcome = decodeJson(
			requireKind(join(room, makeConn(), { token: 'nonsense' }), KIND.WELCOME).payload,
		);
		expect(welcome.slot).toBe(1);
	});

	it('catches a joiner up with keyframe, then events, then owned state', () => {
		const room = makeRoom();
		const a = makeConn();
		const b = makeConn();
		join(room, a);
		join(room, b);
		room.handle(a, encode({ kind: KIND.KEYFRAME }, payload([100])));
		room.handle(a, encode({ kind: KIND.EVENT }, payload([101])));
		room.handle(b, encode({ kind: KIND.SNAPSHOT }, payload([102])));

		const actions = join(room, makeConn(), { name: 'Late' });
		const kinds = decoded(actions)
			.filter((d) => d.to === 2)
			.map((d) => d.env.kind);
		expect(kinds).toEqual([
			KIND.WELCOME,
			KIND.KEYFRAME,
			KIND.EVENT,
			KIND.SNAPSHOT,
			KIND.RESUME,
		]);

		const resume = decodeJson(requireKind(actions, KIND.RESUME).payload);
		expect(resume).toEqual({ keyframe: true, events: 1, truncated: false });
	});

	it('does not echo a rejoiner their own stale snapshot', () => {
		const room = makeRoom();
		const a = makeConn();
		const welcome = decodeJson(requireKind(join(room, a), KIND.WELCOME).payload);
		room.handle(a, encode({ kind: KIND.SNAPSHOT }, payload([1])));
		room.disconnect(a);

		const actions = join(room, makeConn(), { token: welcome.token });
		expect(allOfKind(actions, KIND.SNAPSHOT)).toHaveLength(0);
	});
});

describe('presence and grace', () => {
	it('announces a leave but holds the slot', () => {
		const room = makeRoom();
		const a = makeConn();
		join(room, a);
		const actions = room.disconnect(a);
		expect(decodeJson(requireKind(actions, KIND.PRESENCE).payload)).toMatchObject({
			slot: 0,
			state: 'leave',
		});
		expect(room.players.size).toBe(1);
	});

	it('frees the slot only after the grace window', () => {
		const clock = fakeClock();
		const room = makeRoom({ now: clock.now });
		const a = makeConn();
		join(room, a);
		room.disconnect(a);

		clock.advance(GRACE_MS - 1);
		expect(room.sweep()).toEqual([]);
		expect(room.players.size).toBe(1);

		clock.advance(2);
		const gone = room.sweep();
		expect(decodeJson(requireKind(gone, KIND.PRESENCE).payload)).toMatchObject({
			state: 'gone',
		});
		expect(room.players.size).toBe(0);
		expect(room.isEmpty()).toBe(true);
	});

	it('never sweeps a player who is still connected', () => {
		const clock = fakeClock();
		const room = makeRoom({ now: clock.now });
		join(room, makeConn());
		clock.advance(GRACE_MS * 10);
		expect(room.sweep()).toEqual([]);
	});

	it('drops the snapshot cache for a player who is really gone', () => {
		const clock = fakeClock();
		const room = makeRoom({ now: clock.now });
		const a = makeConn();
		join(room, a);
		room.handle(a, encode({ kind: KIND.SNAPSHOT }, payload([1])));
		room.disconnect(a);
		clock.advance(GRACE_MS + 1);
		room.sweep();
		expect(room.owned.size).toBe(0);
	});
});

describe('abuse limits', () => {
	it('rejects an oversized payload without dropping the player', () => {
		const room = makeRoom();
		const a = makeConn();
		join(room, a);
		const actions = room.handle(a, encode({ kind: KIND.INPUT }, new Uint8Array(5000)));
		expect(errorPayload(actions).code).toBe(ERR.TOO_BIG);
		// Still in the room, still able to play.
		expect(room.handle(a, encode({ kind: KIND.INPUT }, payload([1])))[0]?.to).toBe(TO_OTHERS);
	});

	it('rate-limits a flooding connection, and recovers next window', () => {
		const clock = fakeClock();
		const room = makeRoom({ now: clock.now });
		const a = makeConn(clock.now());
		join(room, a);

		let limited = 0;
		for (let i = 0; i < RATE_MAX_MESSAGES + 10; i++) {
			const actions = room.handle(a, encode({ kind: KIND.INPUT }, payload([i & 0xff])));
			if (firstOfKind(actions, KIND.ERROR)) limited++;
		}
		expect(limited).toBeGreaterThan(0);

		clock.advance(2000);
		expect(
			firstOfKind(room.handle(a, encode({ kind: KIND.INPUT })), KIND.ERROR),
		).toBeUndefined();
	});

	/**
	 * @param {import('../../packages/netplay/src/core.js').RoomCore} room
	 * @param {import('../../packages/netplay/src/core.js').Conn} conn
	 * @param {number} count
	 */
	function flood(room, conn, count) {
		const actions = [];
		for (let i = 0; i < count; i++) {
			actions.push(...room.handle(conn, encode({ kind: KIND.INPUT }, payload([1]))));
		}
		return actions;
	}

	it('reports a flood once per window rather than once per message', () => {
		const room = makeRoom();
		const a = makeConn();
		join(room, a);
		expect(allOfKind(flood(room, a, RATE_MAX_MESSAGES + 50), KIND.ERROR)).toHaveLength(1);
	});

	it('kicks a connection that stays over budget window after window', () => {
		const clock = fakeClock();
		const room = makeRoom({ now: clock.now });
		const a = makeConn(clock.now());
		join(room, a);
		for (let i = 1; i <= RATE_MAX_STRIKES; i++) {
			expect(a.kick).toBe(false);
			flood(room, a, RATE_MAX_MESSAGES + 10);
			expect(a.strikes).toBe(i);
			clock.advance(1100);
		}
		expect(a.kick).toBe(true);
	});

	it('forgives a burst once the connection calms down', () => {
		const clock = fakeClock();
		const room = makeRoom({ now: clock.now });
		const a = makeConn(clock.now());
		join(room, a);
		for (let i = 0; i < RATE_MAX_STRIKES * 2; i++) {
			flood(room, a, RATE_MAX_MESSAGES + 10);
			clock.advance(1100);
			flood(room, a, 40);
			clock.advance(1100);
		}
		expect(a.kick).toBe(false);
	});

	it('kicks an extreme burst straight away', () => {
		const room = makeRoom();
		const a = makeConn();
		join(room, a);
		flood(room, a, RATE_KICK_MESSAGES - 1);
		expect(a.kick).toBe(false);
		flood(room, a, 2);
		expect(a.kick).toBe(true);
	});

	it('kicks a socket that floods without ever saying hello, telling only that socket', () => {
		const room = makeRoom();
		join(room, makeConn());
		const a = makeConn();
		const actions = flood(room, a, RATE_KICK_MESSAGES + 1);
		expect(a.kick).toBe(true);
		expect(actions.every((action) => action.to === TO_SENDER)).toBe(true);
	});

	it('refuses a mismatched build mid-race without telling the racers', () => {
		const room = makeRoom();
		join(room, makeConn());
		room.phase = 'playing';
		const actions = join(room, makeConn(), { buildId: 'stale-build' });
		expect(errorPayload(actions).code).toBe(ERR.VERSION);
		expect(actions.map((action) => action.to)).toEqual([TO_SENDER]);
	});
});

describe('lifecycle', () => {
	it('tracks phase transitions and relays the control message', () => {
		const room = makeRoom();
		const a = makeConn();
		join(room, a);
		const enc = new TextEncoder();

		expect(room.phase).toBe('lobby');
		const started = room.handle(
			a,
			encode({ kind: KIND.CONTROL }, enc.encode('{"type":"start"}')),
		);
		expect(room.phase).toBe('playing');
		expect(started[0]?.to).toBe(TO_ALL);

		room.handle(a, encode({ kind: KIND.CONTROL }, enc.encode('{"type":"results"}')));
		expect(room.phase).toBe('results');
	});

	it('clears cached state when the room returns to the lobby for a rematch', () => {
		const room = makeRoom();
		const a = makeConn();
		join(room, a);
		room.handle(a, encode({ kind: KIND.KEYFRAME }, payload([1])));
		room.handle(a, encode({ kind: KIND.EVENT }, payload([2])));
		room.handle(a, encode({ kind: KIND.SNAPSHOT }, payload([3])));

		room.handle(
			a,
			encode({ kind: KIND.CONTROL }, new TextEncoder().encode('{"type":"lobby"}')),
		);
		expect(room.keyframe).toBeNull();
		expect(room.events).toHaveLength(0);
		expect(room.owned.size).toBe(0);
	});

	it('relays a game-defined control message it does not understand', () => {
		const room = makeRoom();
		const a = makeConn();
		join(room, a);
		const body = new TextEncoder().encode('{"type":"rematch-vote","yes":true}');
		const actions = room.handle(a, encode({ kind: KIND.CONTROL }, body));
		expect(actions[0]?.to).toBe(TO_ALL);
		expect(decodeJson(decoded(actions)[0]?.env.payload ?? new Uint8Array(0))).toEqual({
			type: 'rematch-vote',
			yes: true,
		});
		expect(room.phase).toBe('lobby');
	});
});

describe('storage round-trip', () => {
	it('survives a hibernate and wake with room state intact', () => {
		const room = makeRoom();
		const a = makeConn();
		const b = makeConn();
		join(room, a, { name: 'Ada' });
		join(room, b, { name: 'Bo' });
		room.handle(
			a,
			encode({ kind: KIND.CONTROL }, new TextEncoder().encode('{"type":"start"}')),
		);
		room.handle(a, encode({ kind: KIND.KEYFRAME }, payload([7, 7, 7])));
		room.handle(a, encode({ kind: KIND.EVENT }, payload([8])));
		room.handle(b, encode({ kind: KIND.SNAPSHOT }, payload([9])));

		const stored = room.toStored();
		expect(stored).not.toBeNull();
		const woken = RoomCore.fromStored(JSON.parse(JSON.stringify(stored)));

		expect(woken.phase).toBe('playing');
		expect(woken.order).toBe(1);
		expect(woken.init?.buildId).toBe('build-1');
		expect(woken.players.size).toBe(2);
		expect([...(woken.keyframe ?? [])]).toEqual([...(room.keyframe ?? [])]);
		expect(woken.events).toHaveLength(1);
		expect(woken.owned.get(1)).toBeDefined();
	});

	it('wakes with everyone marked disconnected until sockets reattach', () => {
		const room = makeRoom();
		join(room, makeConn());
		const woken = RoomCore.fromStored(JSON.parse(JSON.stringify(room.toStored())));
		expect(woken.players.get(0)?.connected).toBe(false);
	});

	it('lets a player rejoin by token after a wake', () => {
		const room = makeRoom();
		const a = makeConn();
		const welcome = decodeJson(requireKind(join(room, a), KIND.WELCOME).payload);

		const woken = RoomCore.fromStored(JSON.parse(JSON.stringify(room.toStored())));
		const back = decodeJson(
			requireKind(join(woken, makeConn(), { token: welcome.token }), KIND.WELCOME).payload,
		);
		expect(back.slot).toBe(welcome.slot);
	});

	it('returns null for an uninitialized room', () => {
		expect(new RoomCore().toStored()).toBeNull();
	});
});
