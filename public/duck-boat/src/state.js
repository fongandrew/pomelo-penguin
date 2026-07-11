/**
 * The single threaded game-state object plus the shared JSDoc typedefs every
 * other module references. `createInitialState` captures the resolved DOM
 * elements; the world itself is `null` until the first shift is generated
 * (world gen waits for the intro tap so each run rolls fresh canals).
 */

/** @typedef {import('./constants.js').Animal} Animal */
/** @typedef {import('./constants.js').MapSize} MapSize */

/**
 * A canal-junction node on the (jittered) grid.
 *
 * @typedef {object} Node
 * @property {number} x
 * @property {number} y
 * @property {number} c Grid column.
 * @property {number} r Grid row.
 * @property {number} id Index into `world.nodes`.
 */

/**
 * A straight canal segment between two nodes. `flowSpeed > 0` marks a one-way
 * current "highway"; `flowDir` is +1 (a → b) or -1 (b → a).
 *
 * @typedef {object} Edge
 * @property {Node} a
 * @property {Node} b
 * @property {number} len
 * @property {number} flowDir
 * @property {number} flowSpeed
 * @property {number} id
 */

/**
 * A dock: a mooring pad on the water, a hut on the bank, and the resident
 * critter who lives there. `(x, y)` is the pickup/drop point on the water;
 * `(padX, padY)` the wooden pad; `(hx, hy)` where the hut + critter sit.
 *
 * @typedef {object} Dock
 * @property {Edge} edge
 * @property {number} padX
 * @property {number} padY
 * @property {number} x
 * @property {number} y
 * @property {number} hx
 * @property {number} hy
 * @property {number} ang Edge direction, radians.
 * @property {number} side Which bank (+1/-1) the dock sits on.
 * @property {Animal} animal
 * @property {number} id
 */

/**
 * A scenery tree.
 *
 * @typedef {object} Tree
 * @property {number} x
 * @property {number} y
 * @property {number} size
 * @property {string} tint
 */

/**
 * One generated shift's canal network.
 *
 * @typedef {object} World
 * @property {number} cols
 * @property {number} rows
 * @property {Node[]} nodes
 * @property {Edge[]} edges
 * @property {Map<number, Array<[number, number]>>} adjN Node id → [neighbour id, edge length].
 * @property {Dock[]} docks
 * @property {Tree[]} scenery
 * @property {Node} start Duck spawn node.
 * @property {Set<number>} reach Node ids reachable from `start`.
 */

/** @typedef {'waiting' | 'carried' | 'done'} ParcelState */

/**
 * One delivery job: `sender` (at dock `from`) mails `item` to `receiver` (at
 * dock `to`). The tip decays with `age`; `color` links the pair on the map.
 *
 * @typedef {object} Parcel
 * @property {string} item
 * @property {Dock} from
 * @property {Dock} to
 * @property {Animal} sender
 * @property {Animal} receiver
 * @property {string} color
 * @property {number} base
 * @property {number} tip0
 * @property {number} age
 * @property {ParcelState} state
 */

/**
 * The player's boat. While paddling, `(anchorX, anchorY)` is where the finger
 * landed (in client px) and `(tx, ty)` where it is now — steering is the drag
 * vector between them (a relative "virtual stick").
 *
 * @typedef {object} Duck
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} heading
 * @property {boolean} paddling
 * @property {number} tx
 * @property {number} ty
 * @property {number} anchorX
 * @property {number} anchorY
 */

/**
 * @typedef {object} Ripple
 * @property {number} x
 * @property {number} y
 * @property {number} t
 */

/**
 * A floating score/pickup text.
 *
 * @typedef {object} Floater
 * @property {number} x
 * @property {number} y
 * @property {string} txt
 * @property {number} t
 * @property {string} col
 */

/**
 * A tap target on the expanded planning map, rebuilt each rendered frame.
 *
 * @typedef {object} MapMark
 * @property {number} x
 * @property {number} y
 * @property {number} r
 * @property {Dock} dock
 */

/**
 * Pinch/pan/tap bookkeeping for the expanded planning map.
 *
 * @typedef {object} MapView
 * @property {number} zoom
 * @property {number} panX
 * @property {number} panY
 * @property {Map<number, { x: number, y: number }>} pointers
 * @property {number} pinchDist
 * @property {number} moved
 * @property {{ x: number, y: number, panX: number, panY: number } | null} panStart
 * @property {MapMark[]} marks
 * @property {number} lastTapT
 */

/**
 * Per-shift stats for the summary card.
 *
 * @typedef {object} Stats
 * @property {number} earned
 * @property {number} tips
 * @property {number} bestCombo
 * @property {number} playTime
 */

/**
 * The resolved DOM elements the game drives.
 *
 * @typedef {object} Els
 * @property {HTMLCanvasElement} game
 * @property {HTMLCanvasElement} bigmap
 * @property {HTMLCanvasElement} minicanvas
 * @property {HTMLElement} minimap
 * @property {HTMLElement} moneyval
 * @property {HTMLElement} pkgval
 * @property {HTMLElement} carriedsep
 * @property {HTMLElement} carriedval
 * @property {HTMLElement} mapview
 * @property {HTMLElement} maptitle
 * @property {HTMLElement} mapsub
 * @property {HTMLElement} summary
 * @property {HTMLElement} sumsub
 * @property {HTMLElement} sumstats
 * @property {HTMLElement} intro
 * @property {HTMLButtonElement} resume
 * @property {HTMLButtonElement} regen
 * @property {HTMLButtonElement} nextshift
 */

/**
 * Canvas-size bookkeeping (CSS px + device pixel ratio).
 *
 * @typedef {object} View
 * @property {number} w
 * @property {number} h
 * @property {number} dpr
 */

/**
 * @typedef {object} State
 * @property {Els} els
 * @property {View} view
 * @property {World | null} world
 * @property {number} shift
 * @property {number} money Career total across shifts.
 * @property {MapSize} mapSize
 * @property {Parcel[]} parcels
 * @property {boolean} paused
 * @property {boolean} started
 * @property {Stats} stats
 * @property {number} lastDelivery Timestamp (ms) of the last delivery, for combos.
 * @property {number} combo
 * @property {Parcel | null} selectedParcel
 * @property {MapView} map
 * @property {Duck} duck
 * @property {Set<string>} keys
 * @property {Ripple[]} ripples
 * @property {Floater[]} floaters
 * @property {{ x: number, y: number }} cam
 * @property {boolean} hudDirty
 */

/**
 * @param {Els} els
 * @returns {State}
 */
export function createInitialState(els) {
	return {
		els,
		view: { w: 0, h: 0, dpr: 1 },
		world: null,
		shift: 1,
		money: 0,
		mapSize: 'medium',
		parcels: [],
		paused: true,
		started: false,
		stats: { earned: 0, tips: 0, bestCombo: 0, playTime: 0 },
		lastDelivery: -1e9,
		combo: 0,
		selectedParcel: null,
		map: {
			zoom: 1,
			panX: 0,
			panY: 0,
			pointers: new Map(),
			pinchDist: 0,
			moved: 0,
			panStart: null,
			marks: [],
			lastTapT: 0,
		},
		duck: {
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
			heading: 0,
			paddling: false,
			tx: 0,
			ty: 0,
			anchorX: 0,
			anchorY: 0,
		},
		keys: new Set(),
		ripples: [],
		floaters: [],
		cam: { x: 0, y: 0 },
		hudDirty: true,
	};
}

/**
 * Current payout for a parcel: base fare plus a tip that decays as it waits.
 *
 * @param {Parcel} p
 * @returns {number}
 */
export const parcelValue = (p) => p.base + Math.round(p.tip0 * Math.exp(-p.age / 80));

/**
 * @param {State} state
 * @returns {number}
 */
export const parcelsLeft = (state) => state.parcels.filter((p) => p.state !== 'done').length;
