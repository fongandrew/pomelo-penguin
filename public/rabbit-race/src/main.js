/**
 * Entry point. `start()` wires the canvas, state, effects, input, and loop,
 * opens the changing station over a backdrop course, and exposes a
 * `window.__game` test hook with deterministic drivers. It also owns the
 * "Race a friend" flow: making or joining a room on the netplay relay and
 * handing it to a `Session` (multi.js) as `state.link`.
 */

import { DEFAULT_LOOK, loadSprites, parseLook, RABBITS } from './bunny.js';
import { freshContest } from './carrot.js';
import { buildId, GAME_ID, rememberServer, serverUrl } from './config.js';
import { H, START_X, W } from './constants.js';
import { generateCourse, groundAt } from './course.js';
import {
	clampCamX,
	doJump,
	doPickUp,
	doSearch,
	doTake,
	fixedStep,
	makeRunner,
	startRace,
	update,
} from './game.js';
import { attachInput } from './input.js';
import { startLoop } from './loop.js';
import { Session } from './multi.js';
import { createRoom, NetClient } from './net/client.js';
import { isValidCode, normalizeCode } from './net/codes.js';
import { draw } from './render.js';
import { randomSeed } from './rng.js';
import { createInitialState } from './state.js';
import { createEffects, findUIElements, loadBest, loadLook } from './ui.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./ui.js').Effects} Effects */
/** @typedef {import('./net/client.js').ConnectionState} ConnectionState */

/** Never got into a room for this long after the first try failed: assume a bad code. */
const JOIN_GIVE_UP_MS = 4000;

/**
 * The live room, if any.
 *
 * @typedef {object} Online
 * @property {NetClient} net
 * @property {Session} session
 * @property {string} code
 * @property {ConnectionState} status
 * @property {string} error
 */

export function start() {
	const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('game'));
	if (!canvas) {
		console.error('rabbit-race: #game canvas not found');
		return;
	}
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		console.error('rabbit-race: 2d context unavailable');
		return;
	}
	const gameCanvas = canvas;
	const renderCtx = ctx;

	const look = parseLook(loadLook()) ?? DEFAULT_LOOK;
	void loadSprites();
	const state = createInitialState(randomSeed(), look);
	state.bestSolo = loadBest();
	const effects = createEffects(findUIElements());

	/**
	 * The canvas always fills the stage. The world scale is "fit W×H" (zoomed
	 * in a little on narrow screens) and any leftover box reveals more world:
	 * more course on a wide phone, more sky on a tall one.
	 */
	function resize() {
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const stage = gameCanvas.parentElement;
		const cw = Math.max(1, stage ? stage.clientWidth : window.innerWidth);
		const ch = Math.max(1, stage ? stage.clientHeight : window.innerHeight);
		// Narrow portrait screens zoom in to ~700 world px wide rather than
		// shrinking the bunnies to specks; the spare height becomes sky.
		const scale = Math.min(ch / H, Math.max(cw / W, cw / 700));
		state.view.w = cw / scale;
		state.view.h = ch / scale;
		gameCanvas.style.width = `${cw}px`;
		gameCanvas.style.height = `${ch}px`;
		gameCanvas.width = Math.round(cw * dpr);
		gameCanvas.height = Math.round(ch * dpr);
		state.cam.x = clampCamX(state, state.cam.x);
		state.cam.y = H - state.view.h;
	}
	resize();
	window.addEventListener('resize', resize);

	/** @type {Online | null} */
	let online = null;

	/** Redraw whichever online UI is up: the room panel or the end card. */
	function refreshOnline() {
		if (!online) return;
		if (state.mode === 'station') {
			effects.showLobby({
				panel: 'room',
				code: online.code,
				status: online.status,
				view: online.session.lobbyView(),
				error: online.error,
			});
		} else if (state.mode === 'done') {
			effects.showEndCard(state, online.session.endInfo());
		}
	}

	function openStation() {
		state.mode = 'station';
		state.course = generateCourse(state.seed);
		state.runners = [makeRunner(0, 'You', state.look, START_X)];
		state.contest = freshContest(state.course.spots.length);
		state.rustle = state.course.spots.map(() => 0);
		state.particles = [];
		effects.updateHud(state);
		effects.updateTimer(state);
		effects.showStation(state.look, (l) => {
			state.look = l;
			const me = state.runners[0];
			if (me) me.look = l;
			refreshOnline();
		});
		if (online) refreshOnline();
		else effects.showLobby({ panel: 'solo' });
	}

	function race() {
		effects.unlockAudio();
		if (online) {
			online.session.startNextRace();
			return;
		}
		startRace(state, effects, randomSeed());
	}

	/** @param {string} code */
	function setRoomInUrl(code) {
		const url = new URL(location.href);
		if (code) url.searchParams.set('room', code);
		else url.searchParams.delete('room');
		history.replaceState(null, '', url);
	}

	/**
	 * Join room `code` (which may have just been created).
	 *
	 * @param {string} code
	 */
	async function connect(code) {
		leave();
		const server = serverUrl();
		/**
		 * The live room, but only while it's still the one this client was made
		 * for — callbacks from a socket we've since left must do nothing.
		 *
		 * @returns {Online | null}
		 */
		const mine = () => (online !== null && online.net === net ? online : null);
		/**
		 * The relay answers an unknown code with a bare 404 on the socket upgrade,
		 * which the client can't tell from a flaky network and just retries. If we
		 * have never got in, give up after a few seconds and say so.
		 */
		let welcomed = false;
		/** @type {ReturnType<typeof setTimeout> | null} */
		let giveUp = null;
		/** @type {NetClient} */
		const net = new NetClient({
			serverUrl: server,
			gameId: GAME_ID,
			buildId: await buildId(),
			room: code,
			name: RABBITS[state.look.type].name,
			onStatus: (status) => {
				const o = mine();
				if (!o) return;
				o.status = status;
				if (status === 'reconnecting' && !welcomed && giveUp === null) {
					giveUp = setTimeout(() => {
						if (welcomed || !mine()) return;
						leave();
						effects.showLobby({
							panel: 'join',
							error: `Couldn’t find room ${code}. Check the code and try again.`,
						});
					}, JOIN_GIVE_UP_MS);
				}
				refreshOnline();
			},
			onWelcome: (welcome) => {
				const o = mine();
				if (!o) return;
				welcomed = true;
				if (giveUp !== null) clearTimeout(giveUp);
				o.error = '';
				o.session.onWelcome(welcome);
			},
			onPresence: (msg) => mine()?.session.onPresence(msg),
			onMessage: (env) => mine()?.session.onMessage(env),
			onNeedKeyframe: () => mine()?.session.keyframe(),
			onError: (err) => {
				const o = mine();
				if (!o) return;
				const code = String(err?.code ?? '');
				if (code === 'version' && err?.reloading) return;
				o.error =
					code === 'no_room'
						? 'There’s no room with that code.'
						: code === 'full'
							? 'That room is full.'
							: code === 'version_stuck'
								? 'This game is out of date. Close the tab and open it again.'
								: `The server said: ${code || 'something went wrong'}`;
				if (code === 'no_room' || code === 'full' || code === 'version_stuck') {
					const msg = o.error;
					leave();
					effects.showLobby({ panel: 'join', error: msg });
					return;
				}
				refreshOnline();
			},
		});
		const session = new Session({
			state,
			effects,
			code,
			onLobby: refreshOnline,
			net: {
				get slot() {
					return net.slot;
				},
				serverNow: () => net.serverNow(),
				tick: (dt) => net.clock.step(dt),
				sendEvent: (b) => void net.sendEvent(b),
				sendSnapshot: (b) => void net.sendSnapshot(b),
				sendKeyframe: (b) => void net.sendKeyframe(b),
				sendControl: (v) => void net.sendControl(v),
			},
		});
		online = { net, session, code, status: 'connecting', error: '' };
		state.link = session;
		rememberServer(server);
		setRoomInUrl(code);
		net.connect();
		if (state.mode !== 'station') openStation();
		refreshOnline();
	}

	/** Leave the room (if any) and go back to solo play. */
	function leave() {
		if (!online) return;
		online.net.close();
		online = null;
		state.link = null;
		setRoomInUrl('');
	}

	async function hostRoom() {
		effects.unlockAudio();
		try {
			const room = await createRoom({
				serverUrl: serverUrl(),
				gameId: GAME_ID,
				buildId: await buildId(),
				mode: 'realtime',
			});
			await connect(room.code);
		} catch {
			effects.showLobby({
				panel: 'join',
				error: 'Couldn’t reach the game server. Try again in a moment.',
			});
		}
	}

	function joinRoom() {
		effects.unlockAudio();
		const input = /** @type {HTMLInputElement | null} */ (
			document.getElementById('code-input')
		);
		const code = normalizeCode(input?.value ?? '');
		if (!isValidCode(code)) {
			effects.showLobby({ panel: 'join', error: 'That code doesn’t look right.' });
			return;
		}
		void connect(code);
	}

	openStation();

	// A room code in the URL joins straight away — shared links, and the
	// relay's reload-on-version-mismatch retry, both rely on it.
	const fromUrl = normalizeCode(new URLSearchParams(location.search).get('room') ?? '');
	if (isValidCode(fromUrl)) void connect(fromUrl);

	const teardownInput = attachInput({
		state,
		effects,
		canvas: gameCanvas,
		jleft: document.getElementById('jleft'),
		jright: document.getElementById('jright'),
		takeBtn: document.getElementById('take-btn'),
		helpBtn: document.getElementById('help-btn'),
		helpCloseBtn: document.getElementById('help-close'),
		hint: document.getElementById('hint'),
	});

	/** @type {[string, () => void][]} */
	const buttons = [
		['start-btn', race],
		['again-btn', race],
		['station-btn', openStation],
		['end-station-btn', openStation],
		['friend-btn', () => effects.showLobby({ panel: 'join' })],
		['join-back', () => effects.showLobby({ panel: 'solo' })],
		['host-btn', () => void hostRoom()],
		['join-btn', joinRoom],
		['mp-start-btn', race],
		[
			'leave-btn',
			() => {
				leave();
				openStation();
			},
		],
	];
	for (const [id, fn] of buttons) document.getElementById(id)?.addEventListener('click', fn);

	const stop = startLoop({
		state,
		tick: (s, dt) => update(s, dt, effects),
		draw: (s) => draw(renderCtx, s),
	});

	exposeDebug(
		state,
		effects,
		() => online,
		() => {
			leave();
			teardownInput();
			window.removeEventListener('resize', resize);
			stop();
		},
	);

	registerServiceWorker(() => online !== null);

	console.log('rabbit race booted');
}

/**
 * Register the service worker (deployed builds only — on localhost a cache
 * just gets in the way of editing), and keep it told whether we're in a friend
 * room: an update that took over mid-race would reload the player out of it,
 * so the worker holds its takeover until we leave.
 *
 * @param {() => boolean} inRoom
 */
function registerServiceWorker(inRoom) {
	const host = location.hostname;
	if (!('serviceWorker' in navigator) || host === 'localhost' || host === '127.0.0.1') return;
	navigator.serviceWorker.register('./sw.js').catch(() => {
		// The game works without a worker; it just won't play offline.
	});
	/** @type {boolean | null} */
	let lastSent = null;
	setInterval(() => {
		const active = inRoom();
		if (active === lastSent) return;
		lastSent = active;
		navigator.serviceWorker.controller?.postMessage({ type: 'ROOM_ACTIVE', active });
	}, 1000);
}

/**
 * `window.__game` for e2e tests: live state, pause/resume, a stop teardown,
 * and deterministic drivers.
 *
 * @param {State} state
 * @param {Effects} effects
 * @param {() => Online | null} online
 * @param {() => void} stop
 */
function exposeDebug(state, effects, online, stop) {
	/** @param {number} i */
	const runner = (i) => {
		const r = state.runners[i];
		if (!r) throw new Error(`no runner ${i}`);
		return r;
	};
	const win = /** @type {Window & { __game?: object }} */ (window);
	win.__game = {
		state,
		pause() {
			state.paused = true;
		},
		resume() {
			state.paused = false;
		},
		stop,
		debug: {
			mode: () => state.mode,
			carrot: () => ({ ...state.contest.carrot }),
			winner: () => state.contest.winner,
			runners: () =>
				state.runners.map((r) => ({ id: r.id, name: r.name, x: r.x, remote: r.remote })),
			course: () => state.course,
			runner: (/** @type {number} */ i) => {
				const r = runner(i);
				return { x: r.x, y: r.y, grounded: r.grounded, hurt: r.hurtMs > 0 };
			},
			/**
			 * Start a race on a fixed seed and skip the countdown.
			 *
			 * @param {number} seed
			 */
			begin(seed) {
				startRace(state, effects, seed);
				state.countdownMs = 0;
				state.mode = 'race';
			},
			/**
			 * Stand runner `i` at `x`: on the ground there, or at height `y`
			 * (a platform or treetop).
			 *
			 * @param {number} i
			 * @param {number} x
			 * @param {number} [y]
			 */
			teleport(i, x, y) {
				const r = runner(i);
				r.x = x;
				r.y = y ?? groundAt(state.course, x);
				r.vx = 0;
				r.vy = 0;
				r.grounded = true;
				r.charge = null;
				r.hurtMs = 0;
			},
			/**
			 * @param {number} i
			 * @param {number} c
			 * @param {number} dir
			 */
			jump(i, c, dir) {
				doJump(state, runner(i), effects, c, dir);
			},
			search: (/** @type {number} */ spot) => doSearch(state, effects, spot),
			pickUp: () => doPickUp(state, effects),
			take: () => doTake(state, effects),
			/**
			 * Step the simulation by hand (use with pause()).
			 *
			 * @param {number} [steps]
			 */
			tick(steps = 1) {
				for (let i = 0; i < steps && state.mode === 'race'; i++) fixedStep(state, effects);
			},
		},
		online: {
			status: () => online()?.status ?? 'offline',
			room: () => online()?.code ?? '',
			slot: () => online()?.net.slot ?? -1,
			race: () => online()?.session.race ?? 0,
			host: () => online()?.session.isHost() ?? false,
			players: () => online()?.session.lobbyView().players ?? [],
			/** Host only: start the next race now. */
			startRace: () => online()?.session.startNextRace() ?? false,
		},
	};
}
