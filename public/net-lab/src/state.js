/**
 * The single threaded state object, plus the typedefs the other modules share.
 *
 * The harness deliberately exercises all three state categories at once:
 * `self`/`remote` are owned state, `coins` are contested, and the hazard ring
 * is seed-derived and never transmitted at all.
 */

/** @typedef {import('./net/client.js').NetClient} NetClient */

/**
 * @typedef {object} Dot
 * @property {number} x World units, 0..WORLD.
 * @property {number} y
 * @property {number} hue
 */

/**
 * @typedef {object} Coin
 * @property {number} id
 * @property {number} x
 * @property {number} y
 * @property {number} takenBy -1 while nobody has it.
 * @property {boolean} pending True while our own grab is unconfirmed.
 */

/**
 * @typedef {object} PlayerInfo
 * @property {number} slot
 * @property {string} name
 * @property {boolean} connected
 */

/** World is square in its own units; the view scales to fit. */
export const WORLD = 1000;

export const COIN_COUNT = 6;

/**
 * @typedef {object} Els
 * @property {HTMLCanvasElement} stage
 * @property {HTMLElement} status
 * @property {HTMLElement} roomcode
 * @property {HTMLElement} slotchip
 * @property {HTMLElement} rtt
 * @property {HTMLElement} mode
 * @property {HTMLElement} players
 * @property {HTMLElement} lobby
 * @property {HTMLElement} lobbyerr
 * @property {HTMLInputElement} name
 * @property {HTMLInputElement} code
 * @property {HTMLInputElement} server
 * @property {HTMLButtonElement} host
 * @property {HTMLButtonElement} joinbtn
 */

/**
 * @typedef {object} State
 * @property {Els} els
 * @property {NetClient | null} net
 * @property {number} slot
 * @property {number} seed
 * @property {string} room
 * @property {string} status
 * @property {boolean} joined
 * @property {Dot} self
 * @property {Map<number, PlayerInfo>} players
 * @property {Coin[]} coins
 * @property {{ w: number, h: number, dpr: number, scale: number, ox: number, oy: number }} view
 * @property {number} lastSent
 * @property {number} sentCount
 * @property {number} recvCount
 * @property {string[]} log
 */

/**
 * @param {Els} els
 * @returns {State}
 */
export function createInitialState(els) {
	return {
		els,
		net: null,
		slot: -1,
		seed: 0,
		room: '',
		status: 'idle',
		joined: false,
		self: { x: WORLD / 2, y: WORLD / 2, hue: 0 },
		players: new Map(),
		coins: [],
		view: { w: 1, h: 1, dpr: 1, scale: 1, ox: 0, oy: 0 },
		lastSent: 0,
		sentCount: 0,
		recvCount: 0,
		log: [],
	};
}

/**
 * Resolve the DOM once, loudly. A missing element is a broken build, not
 * something to paper over at every call site.
 *
 * @returns {Els}
 */
export function findEls() {
	/**
	 * @template {Element} T
	 * @param {string} id
	 * @returns {T}
	 */
	function need(id) {
		const el = document.getElementById(id);
		if (!el) throw new Error(`net-lab: missing #${id}`);
		return /** @type {T} */ (/** @type {unknown} */ (el));
	}
	return {
		stage: need('stage'),
		status: need('status'),
		roomcode: need('roomcode'),
		slotchip: need('slotchip'),
		rtt: need('rtt'),
		mode: need('mode'),
		players: need('players'),
		lobby: need('lobby'),
		lobbyerr: need('lobbyerr'),
		name: need('name'),
		code: need('code'),
		server: need('server'),
		host: need('host'),
		joinbtn: need('joinbtn'),
	};
}
