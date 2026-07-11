/** @typedef {import('../../public/duck-boat/src/state.js').State} State */
/** @typedef {import('../../public/duck-boat/src/state.js').Els} Els */
/** @typedef {import('../../public/duck-boat/src/audio.js').Audio} Audio */

/**
 * A no-op classList stand-in for the fake elements below.
 *
 * @returns {{ add: () => void, remove: () => void, contains: () => boolean, toggle: () => void }}
 */
function fakeClassList() {
	return { add() {}, remove() {}, contains: () => false, toggle() {} };
}

/**
 * A minimal fake element good enough for the ui.js writes (textContent /
 * innerHTML / style / classList).
 *
 * @returns {any}
 */
function fakeEl() {
	return { textContent: '', innerHTML: '', style: {}, classList: fakeClassList() };
}

/**
 * Fake `Els` so game verbs that touch the overlays (openMap, showSummary)
 * run under jsdom without the real DOM. Canvas elements are never read by
 * the non-render code paths under test.
 *
 * @returns {Els}
 */
export function fakeEls() {
	return /** @type {Els} */ (
		/** @type {unknown} */ ({
			game: fakeEl(),
			bigmap: fakeEl(),
			minicanvas: fakeEl(),
			minimap: fakeEl(),
			moneyval: fakeEl(),
			pkgval: fakeEl(),
			carriedsep: fakeEl(),
			carriedval: fakeEl(),
			mapview: fakeEl(),
			maptitle: fakeEl(),
			mapsub: fakeEl(),
			summary: fakeEl(),
			sumsub: fakeEl(),
			sumstats: fakeEl(),
			intro: fakeEl(),
			resume: fakeEl(),
			regen: fakeEl(),
			nextshift: fakeEl(),
		})
	);
}

/**
 * A blank game state for testing the pure world/game logic without
 * `createInitialState` (which expects resolved DOM elements).
 *
 * @returns {State}
 */
export function blankState() {
	return /** @type {State} */ (
		/** @type {unknown} */ ({
			els: fakeEls(),
			view: { w: 800, h: 600, dpr: 1 },
			world: null,
			shift: 1,
			money: 0,
			mapSize: 'medium',
			parcels: [],
			paused: false,
			started: true,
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
		})
	);
}

/** @returns {Audio} */
export function silentAudio() {
	return { unlock() {}, pickup() {}, deliver() {}, done() {} };
}

/**
 * A recording stub for CanvasRenderingContext2D: every method is a no-op
 * that logs its name, so draw code can run headless and tests can assert
 * something was drawn.
 *
 * @returns {{ ctx: CanvasRenderingContext2D, calls: string[] }}
 */
export function stubCtx() {
	/** @type {string[]} */
	const calls = [];
	const methods = [
		'save',
		'restore',
		'translate',
		'scale',
		'rotate',
		'transform',
		'setTransform',
		'beginPath',
		'closePath',
		'moveTo',
		'lineTo',
		'arc',
		'arcTo',
		'ellipse',
		'quadraticCurveTo',
		'fill',
		'stroke',
		'fillRect',
		'clearRect',
		'fillText',
		'strokeText',
		'setLineDash',
	];
	/** @type {any} */
	const ctx = { measureText: () => ({ width: 10 }) };
	for (const m of methods) {
		ctx[m] = () => {
			calls.push(m);
		};
	}
	return { ctx: /** @type {CanvasRenderingContext2D} */ (ctx), calls };
}
