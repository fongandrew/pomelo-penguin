/**
 * Racing a friend: one room on the netplay relay, as the game sees it.
 *
 * The three state categories map like this:
 * - **seed-derived**: the course. Each race's seed comes from the room seed and
 *   the race number, so nothing about the course ever crosses the wire, and
 *   smashers/flames run off the shared race clock (relay time minus the start).
 * - **owned**: each bunny. Its owner simulates it and sends a ~20 Hz snapshot;
 *   everyone else draws it ~120 ms in the past through an `OwnedBuffer`.
 * - **contested**: the carrot. Claims (carrot.js) go out as relay events; every
 *   client replays them in the relay's order on top of the last confirmed
 *   contest, with our own still-unconfirmed claims layered on top. A claim the
 *   order refuses just drops out of that layer — that's the rollback.
 *
 * The race itself starts with a `race` event rather than only a control
 * message, because the relay replays events (not control) to a rejoiner: a
 * player whose phone reconnects mid-race still learns the race is on, when it
 * started, and every claim since.
 *
 * Only the lowest connected slot (the "host") starts races, which keeps two
 * players tapping Start at once from producing two different races.
 */

import { OUTFIT_IDS, RABBIT_IDS } from './bunny.js';
import { applyClaim, cloneContest, freshContest } from './carrot.js';
import { COUNTDOWN_MS, GROUND_Y, START_X } from './constants.js';
import { contestChanged, finish, makeRunner, startRace } from './game.js';
import { lerpNumber, OwnedBuffer } from './net/owned.js';
import { Reader, Writer } from './net/pack.js';
import { KIND } from './net/protocol.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Runner} Runner */
/** @typedef {import('./state.js').Link} Link */
/** @typedef {import('./carrot.js').Claim} Claim */
/** @typedef {import('./carrot.js').Contest} Contest */
/** @typedef {import('./bunny.js').Look} Look */
/** @typedef {import('./ui.js').Effects} Effects */
/** @typedef {import('./net/protocol.js').Envelope} Envelope */

/**
 * What the session needs from a `NetClient` — narrow on purpose so tests can
 * drive a session with a fake.
 *
 * @typedef {object} Net
 * @property {number} slot
 * @property {() => number} serverNow
 * @property {(dtSeconds: number) => void} tick Step the clock smoothing.
 * @property {(bytes: Uint8Array) => void} sendEvent
 * @property {(bytes: Uint8Array) => void} sendSnapshot
 * @property {(bytes: Uint8Array) => void} sendKeyframe
 * @property {(value: unknown) => void} sendControl
 */

/**
 * A bunny on the wire.
 *
 * @typedef {object} Snap
 * @property {number} race Race number this snapshot belongs to (0 = lobby).
 * @property {number} x
 * @property {number} y
 * @property {number} vy
 * @property {boolean} grounded
 * @property {number} facing
 * @property {boolean} hurt
 * @property {number} charge 0..1, or -1 when not charging.
 * @property {Look} look
 */

/**
 * @typedef {object} LobbyPlayer
 * @property {number} slot
 * @property {string} name
 * @property {Look | null} look Null until their first snapshot arrives.
 * @property {boolean} me
 * @property {boolean} connected
 */

/**
 * @typedef {object} LobbyView
 * @property {LobbyPlayer[]} players
 * @property {boolean} host This client starts the races.
 * @property {string} hostName
 */

/** Owned-state cadence: racing vs. standing around in the lobby. */
export const SNAPSHOT_HZ = 20;
const LOBBY_SNAPSHOT_HZ = 4;

/** Extra countdown slack so the "Go!" lands together even on a slow link. */
const START_SLACK_MS = 600;

/** Unconfirmed claims older than this are dropped (their echo was lost). */
const PENDING_TIMEOUT_MS = 5000;

/**
 * Wire range for x positions (q16: ~0.6px steps). Must stay above the longest
 * course — a test checks it — or bunnies past it would pin at the edge.
 */
export const X_MAX = 40000;
const Y_MIN = GROUND_Y - 800;
const Y_MAX = GROUND_Y + 200;

/** Event type bytes. */
const EV = { race: 1, search: 2, pickup: 3, take: 4, drop: 5, finish: 6 };

/**
 * A race's course seed: the room seed mixed with the race number. Integer-only
 * so every engine agrees.
 *
 * @param {number} roomSeed
 * @param {number} race
 */
export function raceSeed(roomSeed, race) {
	return (Math.imul(roomSeed >>> 0, 0x9e3779b1) ^ Math.imul(race, 0x85ebca6b)) >>> 0;
}

/**
 * @param {Snap} s
 * @returns {Uint8Array}
 */
export function encodeSnap(s) {
	const flags =
		(s.grounded ? 1 : 0) | (s.facing < 0 ? 2 : 0) | (s.hurt ? 4 : 0) | (s.charge >= 0 ? 8 : 0);
	return new Writer(16)
		.u16(s.race)
		.q16(s.x, 0, X_MAX)
		.q16(s.y, Y_MIN, Y_MAX)
		.i16(Math.round(s.vy))
		.u8(flags)
		.u8(Math.round(Math.max(0, s.charge) * 255))
		.u8(Math.max(0, RABBIT_IDS.indexOf(s.look.type)))
		.u8(Math.max(0, OUTFIT_IDS.indexOf(s.look.outfit)))
		.done();
}

/**
 * @param {Uint8Array} bytes
 * @returns {Snap}
 */
export function decodeSnap(bytes) {
	const r = new Reader(bytes);
	const race = r.u16();
	const x = r.q16(0, X_MAX);
	const y = r.q16(Y_MIN, Y_MAX);
	const vy = r.i16();
	const flags = r.u8();
	const c = r.u8() / 255;
	const type = RABBIT_IDS[r.u8()] ?? 'white';
	const outfit = OUTFIT_IDS[r.u8()] ?? 'none';
	return {
		race,
		x,
		y,
		vy,
		grounded: (flags & 1) !== 0,
		facing: flags & 2 ? -1 : 1,
		hurt: (flags & 4) !== 0,
		charge: flags & 8 ? c : -1,
		look: { type, outfit },
	};
}

/**
 * A relay event: either the race start or a carrot claim. Claims name other
 * runners by relay slot (runner ids are local to each client) and carry a
 * nonce so the sender can match its own echo.
 *
 * @typedef {{ type: 'race', race: number, startAt: number }
 * 	| { type: 'claim', claim: WireClaim, nonce: number }} NetEvent
 */

/**
 * A claim with `take.from` as a relay slot.
 *
 * @typedef {Claim} WireClaim
 */

/**
 * @param {NetEvent} ev
 * @returns {Uint8Array}
 */
export function encodeEvent(ev) {
	const w = new Writer(12);
	if (ev.type === 'race') return w.u8(EV.race).u16(ev.race).u32(ev.startAt).done();
	const c = ev.claim;
	w.u8(EV[c.type]).u16(ev.nonce);
	if (c.type === 'search') w.u8(c.spot);
	else if (c.type === 'take') w.u8(c.from);
	else if (c.type === 'drop') w.q16(c.x, 0, X_MAX);
	return w.done();
}

/**
 * @param {Uint8Array} bytes
 * @returns {NetEvent | null}
 */
export function decodeEvent(bytes) {
	const r = new Reader(bytes);
	const type = r.u8();
	if (type === EV.race) return { type: 'race', race: r.u16(), startAt: r.u32() };
	const nonce = r.u16();
	/** @type {WireClaim} */
	let claim;
	switch (type) {
		case EV.search:
			claim = { type: 'search', spot: r.u8() };
			break;
		case EV.pickup:
			claim = { type: 'pickup' };
			break;
		case EV.take:
			claim = { type: 'take', from: r.u8() };
			break;
		case EV.drop:
			claim = { type: 'drop', x: r.q16(0, X_MAX) };
			break;
		case EV.finish:
			claim = { type: 'finish' };
			break;
		default:
			return null;
	}
	return { type: 'claim', claim, nonce };
}

/**
 * @typedef {object} Pending
 * @property {number} nonce
 * @property {Claim} claim In local runner ids.
 * @property {number} t Race time it was made.
 * @property {number} sentAt Wall clock, for the timeout.
 */

/**
 * @implements {Link}
 */
export class Session {
	/**
	 * @param {object} opts
	 * @param {State} opts.state
	 * @param {Effects} opts.effects
	 * @param {Net} opts.net
	 * @param {string} opts.code Room join code.
	 * @param {() => void} [opts.onLobby] Lobby view changed.
	 */
	constructor({ state, effects, net, code, onLobby }) {
		this.state = state;
		this.effects = effects;
		this.net = net;
		this.code = code;
		this.onLobby = onLobby ?? (() => {});
		this.roomSeed = 0;
		/** @type {Map<number, { slot: number, name: string, connected: boolean }>} */
		this.players = new Map();
		/** @type {Map<number, Look>} */
		this.looks = new Map();
		/** @type {OwnedBuffer<Snap>} */
		this.remote = new OwnedBuffer((a, b, t) => ({
			...b,
			x: lerpNumber(a.x, b.x, t),
			y: lerpNumber(a.y, b.y, t),
			vy: lerpNumber(a.vy, b.vy, t),
		}));
		/** Current race number (0 = none yet) and its start, in relay ticks. */
		this.race = 0;
		this.startAt = 0;
		/** @type {Contest} */
		this.confirmed = freshContest(0);
		/** @type {Pending[]} */
		this.pending = [];
		this.nonce = 0;
		/** @type {Map<number, number>} relay slot -> runner id */
		this.ids = new Map();
		this.sendAccum = 0;
	}

	// ---- Link (what game.js calls) ----

	raceTime() {
		return this.race ? this.net.serverNow() - this.startAt : -Infinity;
	}

	/** @param {Claim} claim */
	claim(claim) {
		if (!this.race) return;
		const nonce = (this.nonce = (this.nonce + 1) & 0xffff);
		this.pending.push({ nonce, claim, t: this.state.t, sentAt: Date.now() });
		const wire =
			claim.type === 'take' ? { type: 'take', from: this.slotOf(claim.from) } : claim;
		this.net.sendEvent(
			encodeEvent({ type: 'claim', claim: /** @type {Claim} */ (wire), nonce }),
		);
		this.rebuild();
	}

	/** @param {number} dt Frame ms. */
	frame(dt) {
		this.net.tick(dt / 1000);
		const now = Date.now();
		const before = this.pending.length;
		this.pending = this.pending.filter((p) => now - p.sentAt < PENDING_TIMEOUT_MS);
		if (this.pending.length !== before) this.rebuild();
		this.syncRemotes();
		this.sendSnapshot(dt);
	}

	/** @returns {import('./ui.js').OnlineEnd} */
	endInfo() {
		return { host: this.isHost(), hostName: this.lobbyView().hostName };
	}

	// ---- Lobby ----

	/** The lowest connected slot runs the races. */
	hostSlot() {
		let host = this.net.slot;
		for (const p of this.players.values()) {
			if (p.connected && p.slot < host) host = p.slot;
		}
		return host;
	}

	isHost() {
		return this.net.slot >= 0 && this.hostSlot() === this.net.slot;
	}

	/** @returns {LobbyView} */
	lobbyView() {
		const players = [...this.players.values()]
			.sort((a, b) => a.slot - b.slot)
			.map((p) => ({
				slot: p.slot,
				name: p.name,
				look: p.slot === this.net.slot ? this.state.look : (this.looks.get(p.slot) ?? null),
				me: p.slot === this.net.slot,
				connected: p.connected,
			}));
		const host = this.players.get(this.hostSlot());
		return { players, host: this.isHost(), hostName: host?.name ?? 'the host' };
	}

	/** How many players are in the room right now (us included). */
	connectedCount() {
		let n = 0;
		for (const p of this.players.values()) if (p.connected) n++;
		return n;
	}

	/**
	 * Host only: start the next race a few seconds from now. A rematch first
	 * resets the room so the relay's replay log starts at this race.
	 *
	 * @returns {boolean}
	 */
	startNextRace() {
		if (!this.isHost()) return false;
		const race = this.race + 1;
		if (this.race) this.net.sendControl({ type: 'lobby' });
		const startAt = Math.round(this.net.serverNow() + COUNTDOWN_MS + START_SLACK_MS);
		this.net.sendEvent(encodeEvent({ type: 'race', race, startAt }));
		this.net.sendControl({ type: 'start' });
		return true;
	}

	// ---- Relay callbacks (wired up in main.js) ----

	/** @param {any} welcome */
	onWelcome(welcome) {
		this.roomSeed = Number(welcome?.seed) >>> 0;
		this.players.clear();
		for (const p of welcome?.players ?? []) {
			this.players.set(p.slot, { slot: p.slot, name: p.name, connected: !!p.connected });
		}
		const me = this.players.get(this.net.slot);
		if (me) me.connected = true;
		// What follows (keyframe, events) is the room's truth: replay it from a
		// clean slate rather than on top of what we already had.
		this.confirmed = freshContest(this.state.course.spots.length);
		this.pending = [];
		this.rebuild();
		this.onLobby();
	}

	/** @param {any} msg */
	onPresence(msg) {
		const slot = Number(msg?.slot);
		if (msg?.state === 'gone') {
			this.players.delete(slot);
			this.remote.drop(slot);
		} else {
			this.players.set(slot, {
				slot,
				name: String(msg?.name ?? 'Bunny'),
				connected: msg?.state === 'join',
			});
		}
		const id = this.ids.get(slot);
		const r = id === undefined ? undefined : this.state.runners[id];
		if (r) r.stale = msg?.state !== 'join';
		this.onLobby();
	}

	/** @param {Envelope} env */
	onMessage(env) {
		if (env.kind === KIND.SNAPSHOT) {
			if (env.slot === this.net.slot) return;
			const snap = decodeSnap(env.payload);
			const old = this.looks.get(env.slot);
			this.looks.set(env.slot, snap.look);
			if (!old || old.type !== snap.look.type || old.outfit !== snap.look.outfit) {
				this.onLobby();
			}
			if (snap.race === this.race) this.remote.push(env.slot, env.serverTick, snap);
			return;
		}
		if (env.kind === KIND.KEYFRAME) {
			this.applyKeyframe(env.payload);
			return;
		}
		if (env.kind === KIND.EVENT) {
			const ev = decodeEvent(env.payload);
			if (!ev) return;
			if (ev.type === 'race') this.beginRace(ev.race, ev.startAt);
			else this.confirm(env, ev.claim, ev.nonce);
		}
	}

	/** The relay wants a checkpoint: the confirmed contest is the room's truth. */
	keyframe() {
		this.net.sendKeyframe(this.encodeKeyframe());
	}

	// ---- Internals ----

	/**
	 * @param {number} race
	 * @param {number} startAt
	 */
	beginRace(race, startAt) {
		// A replayed or duplicate start for a race we're already in changes nothing.
		if (race <= this.race) return;
		this.race = race;
		this.startAt = startAt;
		this.remote = new OwnedBuffer(this.remote.lerp);
		startRace(this.state, this.effects, raceSeed(this.roomSeed, race));
		this.state.countdownMs = startAt - this.net.serverNow();
		this.ids = new Map([[this.net.slot, 0]]);
		const me = this.state.runners[0];
		if (me) me.name = 'You';
		for (const p of [...this.players.values()].sort((a, b) => a.slot - b.slot)) {
			if (p.slot !== this.net.slot && p.connected) this.addRunner(p.slot);
		}
		this.confirmed = freshContest(this.state.course.spots.length);
		this.pending = [];
		this.onLobby();
	}

	/**
	 * @param {number} slot
	 * @returns {Runner}
	 */
	addRunner(slot) {
		const id = this.state.runners.length;
		const look = this.looks.get(slot) ?? { type: 'brown', outfit: 'none' };
		const name = this.players.get(slot)?.name ?? 'Bunny';
		// Others line up just behind the start so the player is drawn in front.
		const r = makeRunner(id, name, look, START_X - 24 * id, true);
		this.state.runners.push(r);
		this.ids.set(slot, id);
		return r;
	}

	/**
	 * @param {number} id Runner id.
	 * @returns {number} Relay slot.
	 */
	slotOf(id) {
		for (const [slot, rid] of this.ids) if (rid === id) return slot;
		return -1;
	}

	/**
	 * @param {number} slot
	 * @returns {number} Runner id, adding a runner for a player we hadn't seen.
	 */
	idOf(slot) {
		const id = this.ids.get(slot);
		if (id !== undefined) return id;
		return this.addRunner(slot).id;
	}

	/**
	 * Fold a relay-ordered claim into the confirmed contest.
	 *
	 * @param {Envelope} env
	 * @param {WireClaim} wire
	 * @param {number} nonce
	 */
	confirm(env, wire, nonce) {
		if (!this.race) return;
		const by = this.idOf(env.slot);
		/** @type {Claim} */
		const claim = wire.type === 'take' ? { type: 'take', from: this.idOf(wire.from) } : wire;
		applyClaim(
			this.confirmed,
			this.state.course.carrotSpot,
			claim,
			by,
			env.serverTick - this.startAt,
		);
		if (env.slot === this.net.slot) {
			this.pending = this.pending.filter((p) => p.nonce !== nonce);
		}
		this.rebuild();
		const winner = this.confirmed.winner;
		if (winner >= 0 && this.state.mode !== 'done') {
			this.state.t = Math.max(this.state.t, env.serverTick - this.startAt);
			finish(this.state, this.effects, winner);
		}
	}

	/** The contest to show: confirmed, plus our own claims still in flight. */
	rebuild() {
		const prev = cloneContest(this.state.contest);
		const next = cloneContest(this.confirmed);
		let beaten = false;
		for (const p of this.pending) {
			const ok = applyClaim(next, this.state.course.carrotSpot, p.claim, 0, p.t);
			if (!ok && p.claim.type !== 'drop' && p.claim.type !== 'finish') beaten = true;
		}
		// The finish only counts once the relay confirms it.
		next.winner = this.confirmed.winner;
		this.state.contest = next;
		contestChanged(this.state, this.effects, prev, beaten);
	}

	/** Move every remote bunny to where its owner was ~120 ms ago. */
	syncRemotes() {
		if (!this.race) return;
		const now = this.net.serverNow();
		for (const slot of this.remote.slots()) {
			if (slot === this.net.slot) continue;
			const sample = this.remote.sample(slot, now);
			if (!sample) continue;
			const r = this.state.runners[this.idOf(slot)];
			if (!r) continue;
			const s = sample.value;
			r.x = s.x;
			r.y = s.y;
			r.vy = s.vy;
			r.grounded = s.grounded;
			r.facing = s.facing;
			r.hurtMs = s.hurt ? 1 : 0;
			r.charge =
				s.charge >= 0 ? { dir: s.facing, c: s.charge, cancel: false, aim: false } : null;
			r.look = s.look;
			const p = this.players.get(slot);
			r.stale = sample.stale || !p || !p.connected;
		}
	}

	/** @param {number} dt */
	sendSnapshot(dt) {
		const racing = this.state.mode === 'countdown' || this.state.mode === 'race';
		const hz = racing ? SNAPSHOT_HZ : LOBBY_SNAPSHOT_HZ;
		this.sendAccum += dt;
		if (this.sendAccum < 1000 / hz) return;
		this.sendAccum = 0;
		const me = this.state.runners[0];
		this.net.sendSnapshot(
			encodeSnap({
				race: racing || this.state.mode === 'done' ? this.race : 0,
				x: me?.x ?? START_X,
				y: me?.y ?? GROUND_Y,
				vy: me?.vy ?? 0,
				grounded: me?.grounded ?? true,
				facing: me?.facing ?? 1,
				hurt: (me?.hurtMs ?? 0) > 0,
				charge: me?.charge ? me.charge.c : -1,
				look: this.state.look,
			}),
		);
	}

	/**
	 * The confirmed contest plus the race it belongs to, for the relay's cache.
	 * Runner ids are local, so holders travel as relay slots.
	 *
	 * @returns {Uint8Array}
	 */
	encodeKeyframe() {
		const c = this.confirmed;
		const at = c.carrot.at === 'hidden' ? 0 : c.carrot.at === 'ground' ? 1 : 2;
		const w = new Writer(32)
			.u16(this.race)
			.u32(this.startAt)
			.u8(at)
			.q16(c.carrot.x, 0, X_MAX)
			.i8(c.carrot.holder >= 0 ? this.slotOf(c.carrot.holder) : -1)
			.f32(c.carrot.since)
			.i8(c.winner >= 0 ? this.slotOf(c.winner) : -1)
			.u8(c.searched.length);
		for (const s of c.searched) w.u8(s ? 1 : 0);
		return w.done();
	}

	/** @param {Uint8Array} bytes */
	applyKeyframe(bytes) {
		const r = new Reader(bytes);
		const race = r.u16();
		const startAt = r.u32();
		this.beginRace(race, startAt);
		if (race !== this.race) return;
		const at = r.u8();
		const x = r.q16(0, X_MAX);
		const holder = r.i8();
		const since = r.f32();
		const winner = r.i8();
		const n = r.u8();
		const c = freshContest(this.state.course.spots.length);
		c.carrot = {
			at: at === 0 ? 'hidden' : at === 1 ? 'ground' : 'held',
			x,
			holder: holder >= 0 ? this.idOf(holder) : -1,
			since,
		};
		for (let i = 0; i < n; i++) c.searched[i] = r.u8() === 1;
		c.winner = winner >= 0 ? this.idOf(winner) : -1;
		this.confirmed = c;
		this.rebuild();
	}
}
