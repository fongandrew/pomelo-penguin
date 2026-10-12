import { describe, expect, it } from 'vitest';

import { GROUND_Y, STEAL_GUARD_MS } from '../../public/rabbit-race/src/constants.js';
import { generateCourse } from '../../public/rabbit-race/src/course.js';
import { doPickUp, doSearch, doTake } from '../../public/rabbit-race/src/game.js';
import {
	decodeEvent,
	decodeSnap,
	encodeEvent,
	encodeSnap,
	raceSeed,
	Session,
	X_MAX,
} from '../../public/rabbit-race/src/multi.js';
import { KIND } from '../../public/rabbit-race/src/net/protocol.js';
import { createInitialState } from '../../public/rabbit-race/src/state.js';
import { stubEffects } from './helpers.js';

/** @typedef {import('../../public/rabbit-race/src/state.js').State} State */

/**
 * A stand-in for the relay: it stamps each message with the current tick and a
 * global order, and delivers only when told to — so a test can let two claims
 * race and decide who got there first.
 */
class FakeRelay {
	constructor(seed = 99) {
		this.seed = seed;
		this.now = 10_000;
		this.order = 0;
		/** @type {{ kind: number, slot: number, payload: Uint8Array, serverTick: number, order: number }[]} */
		this.queue = [];
		/** @type {Map<number, Session>} */
		this.sessions = new Map();
		/** @type {Map<number, string>} */
		this.names = new Map();
	}

	/**
	 * @param {number} slot
	 * @param {string} name
	 */
	join(slot, name) {
		const state = createInitialState(1, { type: slot ? 'brown' : 'white', outfit: 'none' });
		state.rng = () => 0.5;
		const effects = stubEffects();
		const relay = this;
		const session = new Session({
			state,
			effects,
			code: 'ABCD',
			net: {
				slot,
				serverNow: () => relay.now,
				tick: () => {},
				sendEvent: (b) => relay.send(KIND.EVENT, slot, b),
				sendSnapshot: (b) => relay.send(KIND.SNAPSHOT, slot, b),
				sendKeyframe: () => {},
				sendControl: () => {},
			},
		});
		state.link = session;
		this.sessions.set(slot, session);
		this.names.set(slot, name);
		const players = [...this.sessions.keys()].map((s) => ({
			slot: s,
			name: this.names.get(s) ?? '?',
			connected: true,
		}));
		session.onWelcome({ seed: this.seed, players });
		for (const [other, s] of this.sessions) {
			if (other !== slot) s.onPresence({ slot, state: 'join', name });
		}
		return { session, state, effects };
	}

	/**
	 * @param {number} kind
	 * @param {number} slot
	 * @param {Uint8Array} payload
	 */
	send(kind, slot, payload) {
		this.queue.push({
			kind,
			slot,
			payload: payload.slice(),
			serverTick: this.now,
			order: kind === KIND.EVENT ? ++this.order : 0,
		});
	}

	/** Deliver everything queued, in order, to everyone (events echo to the sender). */
	flush() {
		const batch = this.queue.splice(0);
		for (const msg of batch) {
			for (const [slot, s] of this.sessions) {
				if (msg.kind === KIND.SNAPSHOT && slot === msg.slot) continue;
				s.onMessage(/** @type {any} */ ({ ...msg, protoVersion: 1, flags: 0, seq: 0 }));
			}
		}
	}
}

/**
 * Two players in a room with a race under way (countdown over).
 */
function racing() {
	const relay = new FakeRelay();
	const a = relay.join(0, 'Ada');
	const b = relay.join(1, 'Bo');
	expect(a.session.isHost()).toBe(true);
	expect(b.session.isHost()).toBe(false);
	expect(b.session.startNextRace()).toBe(false);
	expect(a.session.startNextRace()).toBe(true);
	relay.flush();
	relay.now += 5000;
	for (const p of [a, b]) {
		p.state.mode = 'race';
		p.state.t = p.session.raceTime();
	}
	return { relay, a, b };
}

/**
 * @param {State} state
 * @param {number} id
 * @param {number} x
 */
function put(state, id, x) {
	const r = state.runners[id];
	if (!r) throw new Error(`no runner ${id}`);
	r.x = x;
	r.y = GROUND_Y;
}

describe('wire formats', () => {
	it('snapshots round-trip within quantization', () => {
		const snap = {
			race: 3,
			x: 4321.5,
			y: GROUND_Y - 120,
			vy: -640,
			grounded: false,
			facing: -1,
			hurt: true,
			charge: 0.5,
			look: /** @type {const} */ ({ type: 'patches', outfit: 'outfit6' }),
		};
		const back = decodeSnap(encodeSnap(snap));
		expect(back).toMatchObject({
			race: 3,
			vy: -640,
			grounded: false,
			facing: -1,
			hurt: true,
			look: snap.look,
		});
		expect(back.x).toBeCloseTo(snap.x, 0);
		expect(back.y).toBeCloseTo(snap.y, 0);
		expect(back.charge).toBeCloseTo(0.5, 2);
		expect(decodeSnap(encodeSnap({ ...snap, charge: -1 })).charge).toBe(-1);
	});

	it('events round-trip', () => {
		/** @type {import('../../public/rabbit-race/src/multi.js').NetEvent[]} */
		const events = [
			{ type: 'race', race: 2, startAt: 123456 },
			{ type: 'claim', nonce: 7, claim: { type: 'search', spot: 4 } },
			{ type: 'claim', nonce: 8, claim: { type: 'pickup' } },
			{ type: 'claim', nonce: 9, claim: { type: 'take', from: 1 } },
			{ type: 'claim', nonce: 10, claim: { type: 'finish' } },
		];
		for (const ev of events) expect(decodeEvent(encodeEvent(ev))).toEqual(ev);
		const drop = decodeEvent(
			encodeEvent({ type: 'claim', nonce: 1, claim: { type: 'drop', x: 5000 } }),
		);
		expect(drop?.type === 'claim' && drop.claim.type === 'drop' && drop.claim.x).toBeCloseTo(
			5000,
			0,
		);
	});

	it('the position range covers the longest course', () => {
		let longest = 0;
		for (let seed = 1; seed <= 300; seed++) {
			longest = Math.max(longest, generateCourse(seed).length);
		}
		expect(longest).toBeLessThan(X_MAX * 0.9);
	});

	it('every race in a room gets its own course', () => {
		expect(raceSeed(42, 1)).toBe(raceSeed(42, 1));
		expect(raceSeed(42, 1)).not.toBe(raceSeed(42, 2));
		expect(raceSeed(42, 1)).not.toBe(raceSeed(43, 1));
	});
});

describe('a two-player race', () => {
	it('starts the same race on both screens, each with the other bunny on it', () => {
		const { a, b } = racing();
		expect(a.state.seed).toBe(b.state.seed);
		expect(a.state.course).toEqual(b.state.course);
		for (const p of [a, b]) {
			expect(p.state.runners).toHaveLength(2);
			expect(p.state.runners[0]?.remote).toBe(false);
			expect(p.state.runners[1]?.remote).toBe(true);
		}
		expect(a.state.runners[1]?.name).toBe('Bo');
		expect(b.state.runners[1]?.name).toBe('Ada');
	});

	it('moves the other bunny from its snapshots', () => {
		const { relay, a, b } = racing();
		put(b.state, 0, 777);
		b.session.sendAccum = 1e9;
		b.session.frame(16);
		relay.flush();
		relay.now += 500;
		a.session.syncRemotes();
		expect(a.state.runners[1]?.x).toBeCloseTo(777, 0);
	});

	it('finding the carrot shows at once, and on the other screen once relayed', () => {
		const { relay, a, b } = racing();
		const k = a.state.course.carrotSpot;
		put(a.state, 0, /** @type {number} */ (a.state.course.spots[k]));
		expect(doSearch(a.state, a.effects, k)).toBe('found');
		expect(a.state.contest.carrot).toMatchObject({ at: 'held', holder: 0 });
		expect(b.state.contest.carrot.at).toBe('hidden');
		relay.flush();
		expect(a.state.contest.carrot).toMatchObject({ at: 'held', holder: 0 });
		expect(a.session.pending).toHaveLength(0);
		// Bo's screen: Ada is runner 1 there.
		expect(b.state.contest.carrot).toMatchObject({ at: 'held', holder: 1 });
		expect(b.effects.toast).toHaveBeenCalledWith('Ada found the golden carrot!');
	});

	it('both grabbing a dropped carrot at once: the first in relay order keeps it', () => {
		const { relay, a, b } = racing();
		for (const p of [a, b]) {
			p.session.confirmed.carrot = { at: 'ground', x: 3000, holder: -1, since: 0 };
			p.session.rebuild();
			put(p.state, 0, 3000);
		}
		// Bo's claim reaches the relay first.
		expect(doPickUp(b.state, b.effects)).toBe(true);
		expect(doPickUp(a.state, a.effects)).toBe(true);
		// Before the relay answers, each thinks they have it.
		expect(a.state.contest.carrot.holder).toBe(0);
		expect(b.state.contest.carrot.holder).toBe(0);
		relay.flush();
		// Bo won; Ada's screen rolls back to Bo (runner 1) holding it.
		expect(b.state.contest.carrot).toMatchObject({ at: 'held', holder: 0 });
		expect(a.state.contest.carrot).toMatchObject({ at: 'held', holder: 1 });
		expect(a.session.pending).toHaveLength(0);
		expect(a.effects.toast).toHaveBeenLastCalledWith('Bo got there first!');
	});

	it('taking the carrot, then finishing with it, ends the race for both', () => {
		const { relay, a, b } = racing();
		const k = a.state.course.carrotSpot;
		put(a.state, 0, /** @type {number} */ (a.state.course.spots[k]));
		doSearch(a.state, a.effects, k);
		relay.flush();

		// Bo catches up and takes it once the guard is over.
		relay.now += STEAL_GUARD_MS + 100;
		b.state.t = b.session.raceTime();
		put(b.state, 0, 5000);
		put(b.state, 1, 5040);
		expect(doTake(b.state, b.effects)).toBe(true);
		relay.flush();
		expect(a.state.contest.carrot.holder).toBe(1);
		expect(b.state.contest.carrot.holder).toBe(0);
		expect(a.effects.toast).toHaveBeenCalledWith('Bo took your golden carrot!');

		// Bo carries it over the line.
		put(b.state, 0, b.state.course.finishX + 5);
		b.state.claimedFinish = false;
		b.session.claim({ type: 'finish' });
		// Not over until the relay confirms it.
		expect(b.state.mode).toBe('race');
		relay.flush();
		expect(b.state.mode).toBe('done');
		expect(a.state.mode).toBe('done');
		expect(b.state.result?.winner).toBe(0);
		expect(a.state.result?.winner).toBe(1);
		expect(a.effects.showEndCard).toHaveBeenCalledWith(a.state, {
			host: true,
			hostName: 'Ada',
		});
	});

	it('a rejoiner rebuilds the carrot from the replayed events', () => {
		const { relay, a } = racing();
		const k = a.state.course.carrotSpot;
		put(a.state, 0, /** @type {number} */ (a.state.course.spots[k]));
		doSearch(a.state, a.effects, k);
		const log = [...relay.queue];
		relay.flush();

		// Bo reloads: a fresh session that only sees the relay's replay.
		const c = new FakeRelay();
		const late = c.join(1, 'Bo');
		late.session.onWelcome({
			seed: relay.seed,
			players: [
				{ slot: 0, name: 'Ada', connected: true },
				{ slot: 1, name: 'Bo', connected: true },
			],
		});
		late.session.onMessage(
			/** @type {any} */ ({
				kind: KIND.EVENT,
				slot: 0,
				payload: encodeEvent({ type: 'race', race: 1, startAt: a.session.startAt }),
				serverTick: a.session.startAt - 3000,
				order: 1,
			}),
		);
		for (const msg of log) late.session.onMessage(/** @type {any} */ (msg));
		expect(late.state.course).toEqual(a.state.course);
		expect(late.state.contest.carrot).toMatchObject({ at: 'held', holder: 1 });
	});

	it('a keyframe carries the confirmed carrot to a fresh client', () => {
		const { relay, a } = racing();
		const k = a.state.course.carrotSpot;
		put(a.state, 0, /** @type {number} */ (a.state.course.spots[k]));
		doSearch(a.state, a.effects, k);
		relay.flush();
		const bytes = a.session.encodeKeyframe();

		const c = new FakeRelay();
		const late = c.join(1, 'Bo');
		late.session.onWelcome({
			seed: relay.seed,
			players: [
				{ slot: 0, name: 'Ada', connected: true },
				{ slot: 1, name: 'Bo', connected: true },
			],
		});
		late.session.applyKeyframe(bytes);
		expect(late.session.race).toBe(1);
		expect(late.state.course).toEqual(a.state.course);
		expect(late.state.contest.carrot).toMatchObject({ at: 'held', holder: 1 });
		expect(late.state.contest.searched[k]).toBe(true);
	});

	it('a dropped player fades out on the other screen', () => {
		const { a } = racing();
		a.session.onPresence({ slot: 1, state: 'leave', name: 'Bo' });
		expect(a.state.runners[1]?.stale).toBe(true);
		a.session.onPresence({ slot: 1, state: 'join', name: 'Bo' });
		expect(a.state.runners[1]?.stale).toBe(false);
	});
});
