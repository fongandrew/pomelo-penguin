/**
 * DOM effects: HUD (golden-carrot box + timer), toasts, countdown, Take
 * button, charge fills, overlays (changing station, help, end card), saved
 * prefs, and the audio passthrough. Everything the game pokes outside the
 * canvas goes through the `Effects` object so game.js never touches the DOM
 * directly (and tests can stub it with plain functions).
 */

import { createAudio } from './audio.js';
import { drawBunny, loadSprites, OUTFIT_IDS, OUTFITS, RABBIT_IDS, RABBITS } from './bunny.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./bunny.js').Look} Look */
/** @typedef {import('./audio.js').SoundName} SoundName */
/** @typedef {import('./multi.js').LobbyView} LobbyView */

/**
 * Which part of the station card's bottom half is showing, and what's in it.
 *
 * @typedef {{ panel: 'solo' }
 * 	| { panel: 'join', error?: string }
 * 	| { panel: 'room', code: string, status: string, view: LobbyView | null, error?: string }} LobbyInfo
 */

/**
 * Online end-of-race context: who won is in `state.result`; this says who
 * starts the next one.
 *
 * @typedef {object} OnlineEnd
 * @property {boolean} host
 * @property {string} hostName
 */

const LOOK_KEY = 'rabbit-race:look';
const BEST_KEY = 'rabbit-race:best-solo';

/**
 * @typedef {object} UIElements
 * @property {HTMLElement | null} modeLabel
 * @property {HTMLElement | null} carrotbox
 * @property {HTMLElement | null} carrotIcon
 * @property {HTMLElement | null} carrotWho
 * @property {HTMLElement | null} timer
 * @property {HTMLElement | null} hint
 * @property {HTMLElement | null} toast
 * @property {HTMLElement | null} countdown
 * @property {HTMLElement | null} jleft
 * @property {HTMLElement | null} jright
 * @property {HTMLElement | null} take
 * @property {HTMLElement | null} stationScreen
 * @property {HTMLCanvasElement | null} preview
 * @property {HTMLElement | null} typeChips
 * @property {HTMLElement | null} outfitChips
 * @property {HTMLElement | null} helpScreen
 * @property {HTMLElement | null} endScreen
 * @property {HTMLElement | null} endTitle
 * @property {HTMLElement | null} endSub
 * @property {HTMLElement | null} againBtn
 * @property {HTMLElement | null} soloPanel
 * @property {HTMLElement | null} joinPanel
 * @property {HTMLElement | null} roomPanel
 * @property {HTMLElement | null} roomCode
 * @property {HTMLElement | null} roomStatus
 * @property {HTMLElement | null} roomPlayers
 * @property {HTMLButtonElement | null} mpStart
 * @property {HTMLElement | null} lobbyErr
 */

/** @returns {UIElements} */
export function findUIElements() {
	const $ = (/** @type {string} */ id) => document.getElementById(id);
	return {
		modeLabel: $('mode-label'),
		carrotbox: $('carrotbox'),
		carrotIcon: $('carrot-icon'),
		carrotWho: $('carrot-who'),
		timer: $('timer'),
		hint: $('hint'),
		toast: $('toast'),
		countdown: $('countdown'),
		jleft: $('jleft'),
		jright: $('jright'),
		take: $('take-btn'),
		stationScreen: $('station-screen'),
		preview: /** @type {HTMLCanvasElement | null} */ ($('preview')),
		typeChips: $('type-chips'),
		outfitChips: $('outfit-chips'),
		helpScreen: $('help-screen'),
		endScreen: $('end-screen'),
		endTitle: $('end-title'),
		endSub: $('end-sub'),
		againBtn: $('again-btn'),
		soloPanel: $('solo-panel'),
		joinPanel: $('join-panel'),
		roomPanel: $('room-panel'),
		roomCode: $('room-code'),
		roomStatus: $('room-status'),
		roomPlayers: $('room-players'),
		mpStart: /** @type {HTMLButtonElement | null} */ ($('mp-start-btn')),
		lobbyErr: $('lobby-err'),
	};
}

/**
 * @typedef {object} Effects
 * @property {(state: State) => void} updateHud Carrot box + mode label.
 * @property {(state: State) => void} updateTimer
 * @property {(msg: string, ms?: number) => void} toast
 * @property {(text: string) => void} setCountdown
 * @property {(on: boolean) => void} setTake
 * @property {(dir: number, c: number, cancel: boolean) => void} setChargeFill
 * @property {() => void} showHint
 * @property {() => void} hideHint
 * @property {() => void} toggleHelp
 * @property {() => void} hideHelp
 * @property {(look: Look, onChange: (look: Look) => void) => void} showStation
 * @property {(info: LobbyInfo) => void} showLobby Station card's bottom half: solo, join or room.
 * @property {(state: State, online?: OnlineEnd) => void} showEndCard
 * @property {() => void} hideOverlays
 * @property {(ms: number) => void} saveBest
 * @property {(name: SoundName) => void} play
 * @property {() => void} unlockAudio
 */

/**
 * @param {number} ms
 */
export function formatTime(ms) {
	const s = Math.max(0, ms) / 1000;
	const m = Math.floor(s / 60);
	const rest = s - m * 60;
	return `${m}:${rest < 10 ? '0' : ''}${rest.toFixed(1)}`;
}

/**
 * Inline golden carrot for the HUD box.
 *
 * @param {boolean} lit
 */
export function carrotSVG(lit) {
	const edge = lit ? '#8a6000' : '#9a9384';
	const body = lit ? 'url(#gc-body)' : '#c9c2b4';
	const leaf = lit ? 'url(#gc-leaf)' : '#a9b3a0';
	const defs = lit
		? `<defs><linearGradient id="gc-body" x1="0" x2="1">` +
			`<stop offset="0" stop-color="#b8860b"/><stop offset=".25" stop-color="#ffd700"/>` +
			`<stop offset=".42" stop-color="#fffbd0"/><stop offset=".6" stop-color="#ffd700"/>` +
			`<stop offset="1" stop-color="#a87400"/></linearGradient>` +
			`<linearGradient id="gc-leaf" x1="0" y1="0" x2="0" y2="1">` +
			`<stop offset="0" stop-color="#fff3a0"/><stop offset="1" stop-color="#d4a20e"/>` +
			`</linearGradient></defs>`
		: '';
	return (
		`<svg viewBox="0 0 24 32" width="18" height="24" aria-hidden="true">` +
		defs +
		`<ellipse cx="9" cy="6" rx="2.5" ry="6" fill="${leaf}" stroke="${edge}" stroke-width=".8" transform="rotate(-25 9 6)"/>` +
		`<ellipse cx="12" cy="5" rx="2.5" ry="6" fill="${leaf}" stroke="${edge}" stroke-width=".8"/>` +
		`<ellipse cx="15" cy="6" rx="2.5" ry="6" fill="${leaf}" stroke="${edge}" stroke-width=".8" transform="rotate(25 15 6)"/>` +
		`<path d="M4 11 Q12 8 20 11 L12 31 Z" fill="${body}" stroke="${edge}" stroke-width="1.5" stroke-linejoin="round"/>` +
		(lit ? `<ellipse cx="9.5" cy="15" rx="1.2" ry="2.6" fill="#fff"/>` : '') +
		`</svg>`
	);
}

/** @returns {unknown} The saved look, unvalidated (see `parseLook`). */
export function loadLook() {
	try {
		const raw = localStorage.getItem(LOOK_KEY);
		return raw ? JSON.parse(raw) : null;
	} catch {
		return null;
	}
}

/** @returns {number | null} */
export function loadBest() {
	try {
		const raw = localStorage.getItem(BEST_KEY);
		const n = raw === null ? NaN : Number(raw);
		return Number.isFinite(n) && n > 0 ? n : null;
	} catch {
		return null;
	}
}

/**
 * @param {UIElements} el
 * @returns {Effects}
 */
export function createEffects(el) {
	const audio = createAudio();
	/** @type {ReturnType<typeof setTimeout> | null} */
	let toastTimer = null;
	/** @type {ReturnType<typeof setTimeout> | null} */
	let endTimer = null;
	/** @type {ReturnType<typeof setTimeout> | null} */
	let hintTimer = null;
	/** @type {ReturnType<typeof setTimeout> | null} */
	let countTimer = null;
	let lastCount = '';
	let lastCarrot = '';
	let hintSeen = false;

	/** @param {Look} look */
	function drawPreview(look) {
		const c = el.preview;
		const ctx = c?.getContext('2d');
		if (!c || !ctx) return;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, c.width, c.height);
		ctx.fillStyle = '#e6f6ff';
		ctx.fillRect(0, 0, c.width, c.height);
		ctx.fillStyle = '#6cc04a';
		ctx.fillRect(0, c.height * 0.8, c.width, c.height * 0.2);
		drawBunny(ctx, c.width * 0.5, c.height * 0.9, look, { scale: 2 });
	}

	/**
	 * A little portrait for a picker chip: the whole bunny, scaled to fit.
	 *
	 * @param {Look} look
	 */
	function thumb(look) {
		const c = document.createElement('canvas');
		c.width = 96;
		c.height = 112;
		const ctx = c.getContext('2d');
		if (ctx) drawBunny(ctx, 46, 106, look, { scale: 1.1 });
		return c;
	}

	return {
		updateHud(state) {
			if (el.modeLabel) {
				el.modeLabel.textContent =
					state.mode === 'station'
						? 'CHANGING STATION'
						: state.link
							? 'RACE A FRIEND'
							: 'TIME TRIAL';
			}
			const c = state.contest.carrot;
			const key = `${state.mode}|${c.at}|${c.holder}`;
			if (key === lastCarrot) return;
			lastCarrot = key;
			const mine = c.at === 'held' && c.holder === 0;
			if (el.carrotIcon) el.carrotIcon.innerHTML = carrotSVG(c.at !== 'hidden');
			el.carrotbox?.classList.toggle('lit', mine);
			el.carrotbox?.classList.toggle('lost', c.at === 'held' && c.holder !== 0);
			if (el.carrotWho) {
				el.carrotWho.textContent =
					c.at === 'hidden'
						? 'Find it!'
						: c.at === 'ground'
							? 'Dropped!'
							: mine
								? 'You! Go!'
								: `${state.runners[c.holder]?.name ?? '?'} has it`;
			}
		},
		updateTimer(state) {
			if (el.timer) el.timer.textContent = formatTime(state.t);
		},
		toast(msg, ms = 2000) {
			const t = el.toast;
			if (!t) return;
			t.textContent = msg;
			t.classList.add('show');
			if (toastTimer) clearTimeout(toastTimer);
			toastTimer = setTimeout(() => t.classList.remove('show'), ms);
		},
		setCountdown(text) {
			const c = el.countdown;
			if (!c || text === lastCount) return;
			lastCount = text;
			c.textContent = text;
			c.classList.remove('pop');
			void c.offsetWidth;
			c.classList.add('pop', 'show');
			if (countTimer) clearTimeout(countTimer);
			if (text === 'Go!') {
				countTimer = setTimeout(() => {
					c.classList.remove('show');
					lastCount = '';
				}, 700);
			}
		},
		setTake(on) {
			el.take?.classList.toggle('show', on);
		},
		setChargeFill(dir, c, cancel) {
			const btn = dir < 0 ? el.jleft : el.jright;
			if (!btn) return;
			const fill = /** @type {HTMLElement | null} */ (btn.querySelector('.fill'));
			if (fill) fill.style.height = `${c * 100}%`;
			btn.classList.toggle('cancel', cancel);
		},
		showHint() {
			if (hintSeen) return;
			hintSeen = true;
			el.hint?.classList.remove('gone');
			if (hintTimer) clearTimeout(hintTimer);
			hintTimer = setTimeout(() => el.hint?.classList.add('gone'), 7000);
		},
		hideHint() {
			if (hintTimer) clearTimeout(hintTimer);
			hintTimer = null;
			el.hint?.classList.add('gone');
		},
		toggleHelp() {
			el.helpScreen?.classList.toggle('show');
		},
		hideHelp() {
			el.helpScreen?.classList.remove('show');
		},
		showStation(look, onChange) {
			let current = { ...look };
			/**
			 * @param {HTMLElement | null} box
			 * @param {string[]} ids
			 * @param {(id: string) => { label: string, look: Look }} info
			 * @param {(id: string) => boolean} selected
			 * @param {(id: string) => void} pick
			 */
			const build = (box, ids, info, selected, pick) => {
				if (!box) return;
				box.innerHTML = '';
				for (const id of ids) {
					const b = document.createElement('button');
					const { label, look: chipLook } = info(id);
					b.className = `chip${selected(id) ? ' on' : ''}`;
					b.dataset['id'] = id;
					b.setAttribute('aria-label', label);
					b.appendChild(thumb(chipLook));
					const name = document.createElement('span');
					name.textContent = label;
					b.appendChild(name);
					b.addEventListener('click', () => pick(id));
					box.appendChild(b);
				}
			};
			const render = () => {
				build(
					el.typeChips,
					RABBIT_IDS,
					(id) => {
						const type = /** @type {Look['type']} */ (id);
						return { label: RABBITS[type].name, look: { ...current, type } };
					},
					(id) => id === current.type,
					(id) => {
						current = { ...current, type: /** @type {Look['type']} */ (id) };
						onChange(current);
						saveLook(current);
						render();
					},
				);
				build(
					el.outfitChips,
					OUTFIT_IDS,
					(id) => {
						const outfit = /** @type {Look['outfit']} */ (id);
						return { label: OUTFITS[outfit].name, look: { ...current, outfit } };
					},
					(id) => id === current.outfit,
					(id) => {
						current = { ...current, outfit: /** @type {Look['outfit']} */ (id) };
						onChange(current);
						saveLook(current);
						render();
					},
				);
				drawPreview(current);
			};
			render();
			// The art may still be downloading on first open; redraw once it's in.
			void loadSprites().then(render);
			if (endTimer) clearTimeout(endTimer);
			endTimer = null;
			el.endScreen?.classList.remove('show');
			el.helpScreen?.classList.remove('show');
			el.stationScreen?.classList.add('show');
			el.take?.classList.remove('show');
			el.countdown?.classList.remove('show');
		},
		showLobby(info) {
			el.soloPanel?.classList.toggle('hidden', info.panel !== 'solo');
			el.joinPanel?.classList.toggle('hidden', info.panel !== 'join');
			el.roomPanel?.classList.toggle('hidden', info.panel !== 'room');
			if (el.lobbyErr)
				el.lobbyErr.textContent = info.panel === 'solo' ? '' : (info.error ?? '');
			if (info.panel !== 'room') return;
			if (el.roomCode) el.roomCode.textContent = info.code;
			const view = info.view;
			const others = view ? view.players.filter((p) => !p.me && p.connected).length : 0;
			if (el.roomStatus) {
				el.roomStatus.textContent =
					info.status !== 'live'
						? info.status === 'reconnecting'
							? 'Reconnecting…'
							: 'Connecting…'
						: others === 0
							? 'Tell your friend this code!'
							: view?.host
								? 'Everyone here? Start the race!'
								: `Waiting for ${view?.hostName ?? 'the host'} to start…`;
			}
			if (el.mpStart) {
				el.mpStart.classList.toggle('hidden', !view?.host);
				el.mpStart.disabled = others === 0;
			}
			const box = el.roomPlayers;
			if (!box) return;
			box.innerHTML = '';
			for (const p of view?.players ?? []) {
				const card = document.createElement('div');
				card.className = `roomplayer${p.connected ? '' : ' away'}`;
				if (p.look) card.appendChild(thumb(p.look));
				else card.appendChild(document.createElement('canvas'));
				const name = document.createElement('span');
				name.textContent = p.me ? `${p.name} (you)` : p.name;
				card.appendChild(name);
				box.appendChild(card);
			}
		},
		showEndCard(state, online) {
			const res = state.result;
			if (!res) return;
			const time = formatTime(res.time);
			if (online) {
				const won = res.winner === 0;
				const who = state.runners[res.winner]?.name ?? 'Your friend';
				if (el.endTitle) el.endTitle.textContent = won ? 'You win! 🎉' : `${who} wins!`;
				if (el.endSub) {
					el.endSub.textContent = won
						? `You carried the golden carrot home in ${time}.`
						: `${who} got the golden carrot over the line in ${time}.`;
				}
				if (el.againBtn) {
					el.againBtn.textContent = online.host
						? 'Race again'
						: `Waiting for ${online.hostName}…`;
					el.againBtn.toggleAttribute('disabled', !online.host);
				}
			} else {
				if (el.endTitle) el.endTitle.textContent = 'Finished! 🎉';
				if (el.endSub) {
					el.endSub.textContent = res.best
						? `New best time: ${time}!`
						: `Time: ${time} · Best: ${formatTime(state.bestSolo ?? res.time)}`;
				}
				if (el.againBtn) {
					el.againBtn.textContent = 'Race again';
					el.againBtn.removeAttribute('disabled');
				}
			}
			if (endTimer) clearTimeout(endTimer);
			endTimer = setTimeout(() => el.endScreen?.classList.add('show'), 900);
		},
		hideOverlays() {
			if (endTimer) clearTimeout(endTimer);
			endTimer = null;
			el.stationScreen?.classList.remove('show');
			el.endScreen?.classList.remove('show');
			el.helpScreen?.classList.remove('show');
		},
		saveBest(ms) {
			try {
				localStorage.setItem(BEST_KEY, String(Math.round(ms)));
			} catch {
				/* private mode — the best time just won't stick */
			}
		},
		play(name) {
			audio.play(name);
		},
		unlockAudio() {
			audio.unlock();
		},
	};
}

/** @param {Look} look */
function saveLook(look) {
	try {
		localStorage.setItem(LOOK_KEY, JSON.stringify(look));
	} catch {
		/* private mode — the look just won't stick */
	}
}
