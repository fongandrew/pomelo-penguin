/**
 * The single threaded game-state object plus the shared JSDoc typedefs every
 * other module references. `createInitialState` captures the resolved DOM
 * elements and the reduced-motion preference; all mutable world data
 * (water bodies, scenery, the live critters) hangs off the returned object and
 * is rebuilt by `newGame` in game.js.
 */

/**
 * A world-space `[x, y]` point. A fixed tuple (not `number[]`) so coordinate
 * access stays a plain `number` under `noUncheckedIndexedAccess`.
 *
 * @typedef {[number, number]} Point
 */

/**
 * A circle making up a water body (ponds are unions of overlapping circles;
 * rivers are circles sampled along a poly-line).
 *
 * @typedef {object} Circle
 * @property {number} x
 * @property {number} y
 * @property {number} r
 */

/**
 * A pond or river. Shared fields plus kind-specific extras (`R` for ponds;
 * `pts`/`width`/`vertical`/`len` for rivers).
 *
 * @typedef {object} Body
 * @property {'pond' | 'river'} kind
 * @property {Circle[]} circles
 * @property {number} cap        Max creatures this body can hold.
 * @property {number} count      Creatures placed so far.
 * @property {number} padCount   Lily pads placed so far.
 * @property {number} [R]        Pond radius.
 * @property {Point[]} [pts]     River centre-line points.
 * @property {number} [width]    River width.
 * @property {boolean} [vertical] River runs top-to-bottom vs left-to-right.
 * @property {number} [len]      River length.
 */

/**
 * A lily pad, used both as scenery and as an optional frog perch.
 *
 * @typedef {object} Pad
 * @property {number} x
 * @property {number} y
 * @property {number} r
 * @property {number} rx
 * @property {number} ry
 */

/**
 * A canopy/bush perch a small creature can sit in, partly hidden by leaves.
 *
 * @typedef {object} Perch
 * @property {number} x
 * @property {number} y
 * @property {number} r
 * @property {string} green
 * @property {'tree' | 'bush'} kind
 */

/**
 * A placed scenery obstacle's footprint, used for collision when scattering
 * critters.
 *
 * @typedef {object} Obstacle
 * @property {number} x
 * @property {number} y
 * @property {number} r
 */

/**
 * A creature spec produced while populating a round, mutated in place as it's
 * assigned a habitat/base/veil and then spawned.
 *
 * @typedef {object} CreatureDef
 * @property {'frog' | 'penguin' | 'animal'} type
 * @property {boolean} target           True for the three babies to find.
 * @property {'amphi' | 'water' | 'air' | 'land'} habitat
 * @property {string} label
 * @property {string} [color]           Frog body colour.
 * @property {string} [emoji]           Animal glyph.
 * @property {string | null} [base]     Ground/pad/water shadow style.
 * @property {string | null} [veil]     `'water'` or `'leaves'` overlay.
 * @property {number} [depth]           Submersion fraction for water veils.
 * @property {string} [wc]              Water-tint `r,g,b` string.
 * @property {string} [leaf]            Leaf colour for canopy veils.
 */

/**
 * A spawned, tappable critter on the board.
 *
 * @typedef {object} CreatureRec
 * @property {HTMLButtonElement} el
 * @property {boolean} isTarget
 * @property {boolean} found
 */

/**
 * The resolved DOM elements the game drives.
 *
 * @typedef {object} Els
 * @property {HTMLElement} play
 * @property {HTMLElement} sizer
 * @property {HTMLElement} world
 * @property {SVGSVGElement} scene
 * @property {HTMLElement} houseEl
 * @property {HTMLElement} winEl
 * @property {HTMLButtonElement} hintBtn
 * @property {HTMLCanvasElement} confetti
 */

/**
 * @typedef {object} State
 * @property {Els} els
 * @property {boolean} reduce          Honour `prefers-reduced-motion`.
 * @property {number} worldW
 * @property {number} worldH
 * @property {number} scale            Current zoom factor.
 * @property {Body[]} bodies           Water bodies for the current round.
 * @property {Pad[]} scenePads
 * @property {Perch[]} scenePerches
 * @property {Obstacle[]} sceneBigObs
 * @property {Obstacle[]} sceneSmallObs
 * @property {{ y: number; svg: string }[]} sceneProps  Depth-sorted ground props (rendered per-element with z-index = base Y).
 * @property {string} targetHex        Mommy frog's (and the babies') colour.
 * @property {CreatureRec[]} creatures
 * @property {number} found            Babies found so far (0–3).
 */

/**
 * Build the initial state. World geometry and content stay empty until
 * `newGame` runs.
 *
 * @param {Els} els
 * @returns {State}
 */
export function createInitialState(els) {
	return {
		els,
		reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
		worldW: 0,
		worldH: 0,
		scale: 1,
		bodies: [],
		scenePads: [],
		scenePerches: [],
		sceneBigObs: [],
		sceneSmallObs: [],
		sceneProps: [],
		targetHex: '#000000',
		creatures: [],
		found: 0,
	};
}
