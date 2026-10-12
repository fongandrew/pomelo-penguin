/**
 * The Durable Object adapter: `RoomCore` wired to Cloudflare's hibernation
 * WebSocket API.
 *
 * The two things that make hibernation viable here are both design decisions
 * upstream of this file: there is no server tick loop, and the relay path never
 * touches storage. What's left is bookkeeping — reattaching sockets after a
 * wake, and flushing state to storage on a schedule rather than per message.
 */

import { LIVENESS_MS, RoomCore, TO_ALL, TO_OTHERS } from '../../packages/netplay/src/core.js';

/** @typedef {import('../../packages/netplay/src/core.js').Conn} Conn */
/** @typedef {import('../../packages/netplay/src/core.js').Action} Action */
/** @typedef {import('../../packages/netplay/src/core.js').RoomInit} RoomInit */
/** @typedef {import('../../packages/netplay/src/core.js').StoredRoom} StoredRoom */

const STORAGE_KEY = 'room';

/**
 * Alarm cadence. Serves four jobs at once: flush dirty state, notice sockets
 * that died without a close frame, expire the reconnect grace window, and
 * reclaim an idle room's storage. Alarms are billed as requests, but a handful
 * per minute is nothing beside the message traffic.
 */
const ALARM_MS = 5000;

/** Delete an empty room's storage after this long with nobody in it. */
const IDLE_REAP_MS = 30 * 60_000;

/**
 * What we attach to each socket. It has to be enough to rebuild the `Conn`
 * after the runtime evicts us — in-memory state does not survive hibernation,
 * but attachments do (16 KiB cap, so this stays deliberately tiny).
 *
 * @typedef {object} SocketAttachment
 * @property {number} slot
 * @property {string} token
 */

export class GameRoom {
	/**
	 * @param {DurableObjectState} ctx
	 * @param {Record<string, unknown>} env
	 */
	constructor(ctx, env) {
		this.ctx = ctx;
		this.env = env;
		/** @type {RoomCore | null} */
		this.core = null;
		/** @type {Map<WebSocket, Conn>} */
		this.conns = new Map();
		/** @type {Map<WebSocket, number>} When each socket attached, for the first liveness window. */
		this.attachedAt = new Map();
		this.dirty = false;
		this.lastActive = Date.now();

		// A text-frame keepalive the runtime answers on our behalf. This is why
		// the protocol keeps binary frames for itself: an auto-response payload is
		// a fixed string, so it can never carry a server tick — but it also never
		// wakes us, which is the entire point.
		this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'o'));
	}

	/**
	 * Load room state and reattach live sockets. Called at the top of every
	 * entry point, because any of them may be the one that wakes us.
	 */
	async hydrate() {
		if (this.core) return this.core;
		const stored = /** @type {StoredRoom | undefined} */ (
			await this.ctx.storage.get(STORAGE_KEY)
		);
		this.core = stored ? RoomCore.fromStored(stored) : new RoomCore();

		// fromStored marks everyone disconnected; the sockets that actually
		// survived the eviction tell us who is really still here.
		for (const ws of this.ctx.getWebSockets()) {
			const att = /** @type {SocketAttachment | null} */ (ws.deserializeAttachment());
			if (!att) continue;
			this.conns.set(ws, {
				slot: att.slot,
				token: att.token,
				windowStart: Date.now(),
				windowCount: 0,
			});
			this.attachedAt.set(ws, Date.now());
			const player = this.core.players.get(att.slot);
			if (player) player.connected = true;
		}
		return this.core;
	}

	/**
	 * @param {Request} request
	 * @returns {Promise<Response>}
	 */
	async fetch(request) {
		const core = await this.hydrate();
		const url = new URL(request.url);

		if (url.pathname.endsWith('/create')) {
			const init = /** @type {RoomInit} */ (await request.json());
			if (core.initialized) {
				return Response.json({ error: 'exists' }, { status: 409 });
			}
			core.create(init);
			await this.flush(true);
			await this.ctx.storage.setAlarm(Date.now() + ALARM_MS);
			return Response.json({ ok: true });
		}

		if (url.pathname.endsWith('/info')) {
			return Response.json({
				exists: core.initialized,
				phase: core.phase,
				players: core.players.size,
			});
		}

		if (request.headers.get('upgrade') !== 'websocket') {
			return new Response('expected websocket', { status: 426 });
		}

		// idFromName auto-vivifies, so an unknown join code lands here on a
		// perfectly healthy but empty object. Refusing it is what stops a typo'd
		// code becoming a silent room of one.
		if (!core.initialized) {
			return Response.json({ error: 'no_room' }, { status: 404 });
		}

		const pair = new WebSocketPair();
		const client = pair[0];
		const server = pair[1];
		this.ctx.acceptWebSocket(server, ['room']);
		server.serializeAttachment({ slot: -1, token: '' });
		this.conns.set(server, { slot: -1, token: '', windowStart: Date.now(), windowCount: 0 });
		this.attachedAt.set(server, Date.now());
		this.lastActive = Date.now();
		await this.ctx.storage.setAlarm(Date.now() + ALARM_MS);

		return new Response(null, { status: 101, webSocket: client });
	}

	/**
	 * The hot path. Note what isn't here: no `await` before the dispatch. A
	 * Durable Object serializes on every await inside a message handler, so
	 * awaiting here would cap the room's throughput at one message per storage
	 * round-trip.
	 *
	 * @param {WebSocket} ws
	 * @param {ArrayBuffer | string} message
	 */
	async webSocketMessage(ws, message) {
		if (typeof message === 'string') return; // keepalive; auto-responded
		const core = await this.hydrate();
		const conn = this.conns.get(ws);
		if (!conn) return;

		const before = conn.slot;
		const actions = core.handle(conn, message);
		this.dispatch(actions, ws);
		this.lastActive = Date.now();
		this.dirty = true;

		// Identity only changes on a successful hello, and that's the one moment
		// worth a synchronous write: it is what a rejoin after eviction depends on.
		if (conn.slot !== before) {
			ws.serializeAttachment({ slot: conn.slot, token: conn.token });
			await this.flush(true);
		}
	}

	/**
	 * @param {WebSocket} ws
	 */
	async webSocketClose(ws) {
		const core = await this.hydrate();
		const conn = this.conns.get(ws);
		this.conns.delete(ws);
		this.attachedAt.delete(ws);
		if (!conn) return;
		this.dispatch(core.disconnect(conn), ws);
		await this.flush(true);
	}

	/**
	 * @param {WebSocket} ws
	 */
	async webSocketError(ws) {
		await this.webSocketClose(ws);
	}

	/**
	 * Flush, sweep, reap. One alarm rather than three timers, because an alarm is
	 * a billed request and rooms are cheap only if we keep them that way.
	 */
	async alarm() {
		const core = await this.hydrate();
		this.reapSilent(core);
		const gone = core.sweep();
		if (gone.length) {
			this.dispatch(gone);
			this.dirty = true;
		}
		await this.flush();

		const idle = this.conns.size === 0 && core.isEmpty();
		if (idle && Date.now() - this.lastActive > IDLE_REAP_MS) {
			await this.ctx.storage.deleteAll();
			return;
		}
		await this.ctx.storage.setAlarm(Date.now() + ALARM_MS);
	}

	/**
	 * Notice sockets that stopped talking without ever sending a close frame —
	 * the tunnel case, and the OS-killed-the-tab case.
	 *
	 * The keepalive is auto-responded so it never reaches `webSocketMessage`,
	 * which means our own bookkeeping can't see it. `getWebSocketAutoResponseTimestamp`
	 * is the runtime's answer to exactly that: it reports when the socket last
	 * had its keepalive answered, without ever having woken us to find out.
	 *
	 * @param {RoomCore} core
	 */
	reapSilent(core) {
		const now = Date.now();
		for (const [ws, conn] of [...this.conns]) {
			const stamp = this.ctx.getWebSocketAutoResponseTimestamp(ws);
			const seen = stamp ? stamp.getTime() : (this.attachedAt.get(ws) ?? now);
			if (now - seen <= LIVENESS_MS) continue;
			this.conns.delete(ws);
			this.attachedAt.delete(ws);
			this.dispatch(core.disconnect(conn), ws);
			this.dirty = true;
			try {
				ws.close(1001, 'silent');
			} catch {
				// already gone
			}
		}
	}

	/**
	 * Persist, if there's anything to persist. The free plan allows 100k SQLite
	 * row writes a day; a write per message would burn that in an afternoon, so
	 * this is called from the alarm and from state transitions only.
	 *
	 * @param {boolean} [force]
	 */
	async flush(force = false) {
		if (!force && !this.dirty) return;
		const stored = this.core?.toStored();
		if (!stored) return;
		await this.ctx.storage.put(STORAGE_KEY, stored);
		this.dirty = false;
	}

	/**
	 * Fan out.
	 *
	 * No backpressure check here, unlike the Node adapter: Cloudflare's
	 * Worker-side WebSocket exposes no `bufferedAmount`, so there is nothing to
	 * measure. Its own overflow behaviour is to close the socket, and that turns
	 * out to be the better outcome anyway — a client whose downlink is dead
	 * enough to fill the buffer wants a reconnect and a hard snap to the current
	 * keyframe, not a slow drip of stale positions. The `latest` flag on an
	 * action is still honoured by the Node adapter and still documents which
	 * messages are safe to drop.
	 *
	 * @param {Action[]} actions
	 * @param {WebSocket} [sender]
	 */
	dispatch(actions, sender) {
		if (actions.length === 0) return;
		for (const action of actions) {
			for (const [ws, conn] of this.conns) {
				if (action.to === TO_OTHERS && ws === sender) continue;
				if (action.to >= 0 && conn.slot !== action.to) continue;
				if (action.to < 0 && action.to !== TO_ALL && action.to !== TO_OTHERS) continue;
				try {
					ws.send(action.bytes);
				} catch {
					// A socket that died between the check and the send is the
					// close handler's problem, not this loop's.
					this.conns.delete(ws);
				}
			}
		}
	}
}
