/**
 * Entry point. Wires the netplay SDK to the harness and exposes `window.__game`
 * so Playwright can read engine state instead of diffing pixels.
 */

import { buildId, GAME_ID, rememberServer, serverUrl } from './config.js';
import {
	applyKeyframe,
	coinAt,
	decodeDot,
	decodeGrab,
	encodeDot,
	encodeGrab,
	encodeKeyframe,
	makeCoins,
	SNAPSHOT_HZ,
} from './game.js';
import { startLoop } from './loop.js';
import { createRoom, NetClient } from './net/client.js';
import { isValidCode, normalizeCode } from './net/codes.js';
import { ContestedLog } from './net/events.js';
import { lerpNumber, OwnedBuffer } from './net/owned.js';
import { KIND } from './net/protocol.js';
import { render } from './render.js';
import { createInitialState, findEls, WORLD } from './state.js';
import { hideLobby, renderChips, renderPlayers, showLobbyError } from './ui.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Dot} Dot */

export function start() {
	/** @type {import('./state.js').Els} */
	let els;
	try {
		els = findEls();
	} catch (err) {
		console.error(err);
		return;
	}
	const ctx = els.stage.getContext('2d');
	if (!ctx) {
		console.error('net-lab: 2d context unavailable');
		return;
	}

	const state = createInitialState(els);
	els.server.value = serverUrl();

	/**
	 * Remote owned state. Dots blend component-wise; hue is discrete so it just
	 * takes the newer value.
	 *
	 * @type {OwnedBuffer<Dot>}
	 */
	const remote = new OwnedBuffer((a, b, t) => ({
		x: lerpNumber(a.x, b.x, t),
		y: lerpNumber(a.y, b.y, t),
		hue: b.hue,
	}));

	/** @type {ContestedLog<{ coin: number, by: number }>} */
	const contested = new ContestedLog({
		apply: ({ coin, by }) => {
			const c = state.coins[coin];
			if (!c) return;
			c.takenBy = by;
			c.pending = false;
		},
		undo: ({ coin }) => {
			const c = state.coins[coin];
			if (!c) return;
			c.takenBy = -1;
			c.pending = false;
		},
		keyOf: ({ coin }) => `coin:${coin}`,
	});

	/** @type {Map<number, number>} local grab id per coin, to correlate our echo */
	const grabIds = new Map();

	function resize() {
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const w = window.innerWidth;
		const h = window.innerHeight;
		state.view.dpr = dpr;
		state.view.w = w;
		state.view.h = h;
		els.stage.width = w * dpr;
		els.stage.height = h * dpr;
		els.stage.style.width = `${w}px`;
		els.stage.style.height = `${h}px`;
		// Fit the square world into the viewport and centre it.
		const scale = Math.min(w, h) / WORLD;
		state.view.scale = scale;
		state.view.ox = (w - WORLD * scale) / 2;
		state.view.oy = (h - WORLD * scale) / 2;
	}
	resize();
	window.addEventListener('resize', resize);

	/**
	 * @param {number} clientX
	 * @param {number} clientY
	 * @returns {{ x: number, y: number }}
	 */
	function toWorld(clientX, clientY) {
		return {
			x: (clientX - state.view.ox) / state.view.scale,
			y: (clientY - state.view.oy) / state.view.scale,
		};
	}

	/**
	 * @param {number} x
	 * @param {number} y
	 */
	function moveTo(x, y) {
		state.self.x = Math.max(0, Math.min(WORLD, x));
		state.self.y = Math.max(0, Math.min(WORLD, y));
	}

	/**
	 * @param {number} x
	 * @param {number} y
	 */
	function tryGrab(x, y) {
		const coin = coinAt(state, x, y);
		if (!coin || !state.net || state.slot < 0) return;
		coin.pending = true;
		// Optimistic: the coin is ours on this screen before the server has
		// spoken. If we lose the race, ContestedLog takes it back.
		const localId = contested.predict({ coin: coin.id, by: state.slot });
		grabIds.set(coin.id, localId);
		state.net.sendEvent(encodeGrab(coin.id));
	}

	let dragging = false;
	els.stage.addEventListener('pointerdown', (ev) => {
		if (!state.joined) return;
		const { x, y } = toWorld(ev.clientX, ev.clientY);
		const coin = coinAt(state, x, y);
		if (coin) {
			tryGrab(x, y);
			return;
		}
		dragging = true;
		els.stage.setPointerCapture(ev.pointerId);
		moveTo(x, y);
	});
	els.stage.addEventListener('pointermove', (ev) => {
		if (!dragging) return;
		const { x, y } = toWorld(ev.clientX, ev.clientY);
		moveTo(x, y);
	});
	const endDrag = () => {
		dragging = false;
	};
	els.stage.addEventListener('pointerup', endDrag);
	els.stage.addEventListener('pointercancel', endDrag);

	/**
	 * @param {import('./net/protocol.js').Envelope} env
	 */
	function onMessage(env) {
		state.recvCount++;
		if (env.kind === KIND.SNAPSHOT) {
			remote.push(env.slot, env.serverTick, decodeDot(env.payload));
			return;
		}
		if (env.kind === KIND.KEYFRAME) {
			applyKeyframe(state, env.payload);
			return;
		}
		if (env.kind === KIND.EVENT) {
			const coin = decodeGrab(env.payload);
			const mine = env.slot === state.slot;
			const localId = grabIds.get(coin);
			contested.resolve({
				slot: env.slot,
				order: env.order,
				detail: { coin, by: env.slot },
				mine,
				...(mine && localId !== undefined ? { localId } : {}),
			});
			if (mine) grabIds.delete(coin);
			renderPlayers(state);
		}
	}

	/**
	 * @param {string} room
	 * @param {number} seed
	 */
	async function connect(room, seed) {
		const build = await buildId();
		state.room = room;
		state.seed = seed;
		state.coins = makeCoins(seed);
		state.self.hue = 0;

		const net = new NetClient({
			serverUrl: els.server.value.trim(),
			gameId: GAME_ID,
			buildId: build,
			room,
			name: els.name.value.trim() || 'Player',
			onStatus: (status) => {
				state.status = status;
				renderChips(state);
			},
			onWelcome: (welcome) => {
				state.slot = welcome.slot;
				state.seed = welcome.seed;
				state.coins = makeCoins(welcome.seed);
				state.self.hue = welcome.slot;
				state.joined = true;
				state.players.clear();
				for (const p of welcome.players ?? []) state.players.set(p.slot, p);
				hideLobby(state);
				renderChips(state);
				renderPlayers(state);
			},
			onPresence: (msg) => {
				if (msg.state === 'gone') {
					state.players.delete(msg.slot);
					remote.drop(msg.slot);
				} else {
					state.players.set(msg.slot, {
						slot: msg.slot,
						name: msg.name,
						connected: msg.state === 'join',
					});
				}
				renderPlayers(state);
			},
			onResume: () => {
				// A rejoin is a hard resync: the keyframe and the event tail we were
				// just sent are the truth, so any prediction still in flight is void.
				contested.reset();
				grabIds.clear();
			},
			onNeedKeyframe: () => {
				net.sendKeyframe(encodeKeyframe(state));
			},
			onMessage,
			onError: (err) => {
				state.log.push(`error:${err?.code ?? 'unknown'}`);
				if (err?.code === 'version_stuck') {
					showLobbyError(state, 'This game is out of date. Close the tab and reopen it.');
				} else if (err?.code && err.code !== 'version') {
					showLobbyError(state, `Server said: ${err.code}`);
				}
			},
		});
		state.net = net;
		net.connect();
		rememberServer(els.server.value.trim());
	}

	els.host.addEventListener('click', async () => {
		els.host.disabled = true;
		showLobbyError(state, '');
		try {
			const server = els.server.value.trim();
			const room = await createRoom({
				serverUrl: server,
				gameId: GAME_ID,
				buildId: await buildId(),
				mode: 'realtime',
			});
			await connect(room.code, room.seed);
		} catch (err) {
			showLobbyError(state, err instanceof Error ? err.message : 'could not start a room');
		} finally {
			els.host.disabled = false;
		}
	});

	els.joinbtn.addEventListener('click', async () => {
		const code = normalizeCode(els.code.value);
		if (!isValidCode(code)) {
			showLobbyError(state, 'That code does not look right.');
			return;
		}
		showLobbyError(state, '');
		// The seed arrives in the welcome; this is a placeholder until then.
		await connect(code, 0);
	});

	// A room code in the URL joins straight away, which is what makes the
	// version-mismatch reload retry automatic.
	const fromUrl = normalizeCode(new URLSearchParams(location.search).get('room') ?? '');
	if (isValidCode(fromUrl)) {
		els.code.value = fromUrl;
		connect(fromUrl, 0);
	}

	let sendAccum = 0;
	const stop = startLoop((dt) => {
		const net = state.net;
		if (net) {
			net.clock.step(dt);
			sendAccum += dt;
			if (state.joined && sendAccum >= 1 / SNAPSHOT_HZ) {
				sendAccum = 0;
				if (net.sendSnapshot(encodeDot(state.self))) state.sentCount++;
			}
			contested.expire();
		}

		/** @type {Map<number, { value: Dot, stale: boolean }>} */
		const remotes = new Map();
		const serverNow = net ? net.serverNow() : 0;
		for (const slot of remote.slots()) {
			if (slot === state.slot) continue;
			const sample = remote.sample(slot, serverNow);
			if (sample) remotes.set(slot, sample);
		}
		render(ctx, state, remotes);
		renderChips(state);
	});

	/**
	 * Test hook. Playwright reads engine state through this rather than diffing
	 * canvas pixels — see the repo conventions.
	 */
	// @ts-expect-error - test hook, deliberately untyped on window
	window.__game = {
		state,
		remote,
		contested,
		stop,
		debug: {
			status: () => state.status,
			slot: () => state.slot,
			room: () => state.room,
			seed: () => state.seed,
			joined: () => state.joined,
			coins: () => state.coins.map((c) => ({ id: c.id, takenBy: c.takenBy })),
			players: () => [...state.players.values()],
			remoteSlots: () => remote.slots(),
			counts: () => ({ sent: state.sentCount, recv: state.recvCount }),
			log: () => [...state.log],
		},
		drivers: {
			/**
			 * @param {number} x
			 * @param {number} y
			 */
			moveTo: (x, y) => moveTo(x, y),
			/** @param {number} coinId */
			grab: (coinId) => {
				const coin = state.coins[coinId];
				if (coin) tryGrab(coin.x, coin.y);
			},
			/** @param {string} name */
			setName: (name) => {
				els.name.value = name;
			},
		},
	};

	registerServiceWorker(state);

	console.log('net lab booted');
}

/**
 * Register the service worker, and keep it informed about whether we are in a
 * room. An update that activates mid-race would reload the player out of the
 * game, so the worker holds its takeover until `joined` goes false again.
 *
 * @param {State} state
 */
function registerServiceWorker(state) {
	if (!('serviceWorker' in navigator)) return;
	navigator.serviceWorker.register('./sw.js').catch(() => {
		// A harness that can't register a worker still works; nothing to do.
	});

	let lastSent = /** @type {boolean | null} */ (null);
	setInterval(() => {
		const active = state.joined;
		if (active === lastSent) return;
		lastSent = active;
		navigator.serviceWorker.controller?.postMessage({ type: 'ROOM_ACTIVE', active });
	}, 1000);
}
