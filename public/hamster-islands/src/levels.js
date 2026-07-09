/**
 * The five ocean crossings, in order. Pure data — world.js turns a level into
 * Matter bodies and hazard state. Each level is a west→east chain of islands
 * (every plain island is a checkpoint) and layers in one or two new quirks:
 *
 *   1. Atlantic — gentle intro: one shark, one jumping fish.
 *   2. Indian — jumping fish everywhere, crabs on the islands, spiky urchins
 *      you must bridge over, and a first climbing rock.
 *   3. Southern — storm seas: headwind gusts (hide behind a tall crate!) and
 *      rolling waves that wash low rafts, so stacks need height.
 *   4. Pacific — ring of fire: volcano islands that erupt on a cycle (not
 *      checkpoints!), a current that drifts all rafts together, more sharks.
 *   5. Arctic — everything is slippery: icy islands and an all-ice kit, plus a
 *      shark and a tall frozen rock.
 */

/** @typedef {import('./items.js').ItemKind} ItemKind */

/**
 * @typedef {object} IslandSpec
 * @property {number} x Center X in world px.
 * @property {number} hw Half-width of the walkable top.
 * @property {{ period: number, phase: number }} [volcano] Erupting island — never a checkpoint.
 * @property {boolean} [crab] A pinchy crab patrols this island's top.
 */

/**
 * @typedef {object} Theme
 * @property {string} skyTop
 * @property {string} skyBot
 * @property {string} seaTop
 * @property {string} seaBot
 * @property {string} sun
 * @property {string} sand1 Island underside.
 * @property {string} sand2 Island beach.
 * @property {string} grass Island top cover (snow on the Arctic).
 * @property {'fish' | 'snow'} ambient Background drift particles.
 */

/**
 * @typedef {object} Level
 * @property {string} id
 * @property {string} name
 * @property {string} label Topbar caption, e.g. 'ATLANTIC · LEVEL 1'.
 * @property {string} tagline One-liner on the level-select card.
 * @property {string} emoji
 * @property {number} worldW
 * @property {Theme} theme
 * @property {IslandSpec[]} islands First is the start, last is the finish.
 * @property {{ x: number, top: number }[]} rocks Static climbing rocks (top = world Y of the peak).
 * @property {{ x0: number, x1: number }[]} sharks Patrol ranges.
 * @property {{ x: number, period: number, phase: number }[]} fish Jumping-fish spouts.
 * @property {{ x: number }[]} urchins Spiky shells at the waterline — never land on these.
 * @property {{ period: number, warn: number, gust: number, strength: number, dir: 1 | -1 } | null} wind
 * @property {{ rest: number, height: number, speed: number } | null} waves `rest` = calm ms between sweeps.
 * @property {{ period: number, strength: number } | null} current
 * @property {boolean} ice Islands (and rocks) are slippery.
 * @property {Partial<Record<ItemKind, number>>} kit Items available in the tray.
 * @property {string} intro Toast shown when the level starts.
 * @property {string} winText
 */

/** @type {Theme} */
const BLUE = {
	skyTop: '#bfe9ff',
	skyBot: '#eafaff',
	seaTop: '#56bcdd',
	seaBot: '#2a7fae',
	sun: 'rgba(255,234,170,.9)',
	sand1: '#c69a57',
	sand2: '#e9c98c',
	grass: '#8fd18a',
	ambient: 'fish',
};

/** @type {Level[]} */
export const LEVELS = [
	{
		id: 'atlantic',
		name: 'Atlantic',
		label: 'ATLANTIC · LEVEL 1',
		tagline: 'A calm first crossing — mind the shark!',
		emoji: '⛵',
		worldW: 4220,
		theme: BLUE,
		// Varied rhythm: no gap is jumpable unaided — a long shark crossing
		// mid-level, a big island to regroup on, a second shark near the end.
		islands: [
			{ x: 95, hw: 72 },
			{ x: 620, hw: 48 },
			{ x: 1150, hw: 65 },
			{ x: 1800, hw: 42 },
			{ x: 2400, hw: 70 },
			{ x: 2980, hw: 50 },
			{ x: 3560, hw: 60 },
			{ x: 4100, hw: 75 },
		],
		rocks: [],
		sharks: [
			{ x0: 1260, x1: 1700 },
			{ x0: 3060, x1: 3480 },
		],
		fish: [
			{ x: 2050, period: 2200, phase: 0 },
			{ x: 3750, period: 2400, phase: 0.3 },
		],
		urchins: [],
		wind: null,
		waves: null,
		current: null,
		ice: false,
		kit: { plank: 6, short: 2, crate: 3, barrel: 2, bigcrate: 1 },
		intro: 'Hop island to island — every island is a checkpoint! 🚩',
		winText: 'The hamster crossed the Atlantic!',
	},
	{
		id: 'indian',
		name: 'Indian',
		label: 'INDIAN · LEVEL 2',
		tagline: 'Jumping fish, pinchy crabs and spiky shells',
		emoji: '🦀',
		worldW: 4300,
		theme: {
			skyTop: '#c8f4ef',
			skyBot: '#fdf6df',
			seaTop: '#39c6c0',
			seaBot: '#1e8f96',
			sun: 'rgba(255,220,130,.95)',
			sand1: '#cfa057',
			sand2: '#f2d795',
			grass: '#7fd47f',
			ambient: 'fish',
		},
		islands: [
			{ x: 95, hw: 72 },
			{ x: 620, hw: 50, crab: true },
			{ x: 1130, hw: 55 },
			{ x: 1680, hw: 60, crab: true },
			{ x: 2350, hw: 55 },
			{ x: 2900, hw: 50, crab: true },
			{ x: 3480, hw: 55 },
			{ x: 4180, hw: 75 },
		],
		rocks: [{ x: 3150, top: 340 }],
		sharks: [],
		fish: [
			{ x: 830, period: 2000, phase: 0 },
			{ x: 2050, period: 2400, phase: 0 },
			{ x: 2160, period: 2400, phase: 0.5 },
			{ x: 3850, period: 2000, phase: 0.25 },
		],
		urchins: [{ x: 1300 }, { x: 1420 }, { x: 2620 }],
		wind: null,
		waves: null,
		current: null,
		ice: false,
		kit: { plank: 5, short: 3, slab: 1, crate: 3, barrel: 2 },
		intro: 'Never touch the spiky shells — bridge right over them! 🐚',
		winText: 'The hamster crossed the Indian Ocean!',
	},
	{
		id: 'southern',
		name: 'Southern',
		label: 'SOUTHERN · LEVEL 3',
		tagline: 'Stormy! Gusty wind and big rolling waves',
		emoji: '🌊',
		worldW: 4400,
		theme: {
			skyTop: '#9db8c9',
			skyBot: '#d7e4ea',
			seaTop: '#3d7f9e',
			seaBot: '#1d4d68',
			sun: 'rgba(235,235,235,.55)',
			sand1: '#b08d55',
			sand2: '#d9bd85',
			grass: '#6faa72',
			ambient: 'fish',
		},
		islands: [
			{ x: 95, hw: 72 },
			{ x: 650, hw: 60 },
			{ x: 1250, hw: 55 },
			{ x: 1900, hw: 60 },
			{ x: 2550, hw: 55 },
			{ x: 3200, hw: 60 },
			{ x: 4280, hw: 75 },
		],
		rocks: [
			{ x: 1600, top: 295 },
			{ x: 3550, top: 315 },
		],
		sharks: [{ x0: 2700, x1: 3080 }],
		fish: [],
		urchins: [],
		wind: { period: 8000, warn: 1300, gust: 1700, strength: 0.00042, dir: -1 },
		waves: { rest: 8000, height: 44, speed: 0.34 },
		current: null,
		ice: false,
		kit: { plank: 4, slab: 3, crate: 4, bigcrate: 2, barrel: 1 },
		intro: 'Wind! Wait for the gust to pass, or hide behind a big crate 📦',
		winText: 'The hamster crossed the Southern Ocean!',
	},
	{
		id: 'pacific',
		name: 'Pacific',
		label: 'PACIFIC · LEVEL 4',
		tagline: 'Volcano islands and a drifting current',
		emoji: '🌋',
		worldW: 4900,
		theme: {
			skyTop: '#ffd9b0',
			skyBot: '#fff3e0',
			seaTop: '#3f8fbc',
			seaBot: '#1d4f7e',
			sun: 'rgba(255,160,90,.95)',
			sand1: '#8a7666',
			sand2: '#cbb391',
			grass: '#86c17c',
			ambient: 'fish',
		},
		islands: [
			{ x: 95, hw: 72 },
			{ x: 680, hw: 60 },
			{ x: 1300, hw: 60, volcano: { period: 8000, phase: 0 } },
			{ x: 1900, hw: 55 },
			{ x: 2550, hw: 60, volcano: { period: 9000, phase: 0.45 } },
			{ x: 3150, hw: 55 },
			{ x: 3750, hw: 60, volcano: { period: 8500, phase: 0.2 } },
			{ x: 4350, hw: 50 },
			{ x: 4780, hw: 75 },
		],
		rocks: [],
		sharks: [
			{ x0: 850, x1: 1180 },
			{ x0: 3320, x1: 3650 },
		],
		fish: [{ x: 2200, period: 2200, phase: 0 }],
		urchins: [],
		wind: null,
		waves: null,
		current: { period: 6500, strength: 0.9 },
		ice: false,
		kit: { plank: 5, slab: 2, crate: 3, bigcrate: 2, barrel: 2 },
		intro: 'Volcano islands erupt — hop off before the lava! 🌋',
		winText: 'The hamster crossed the Pacific!',
	},
	{
		id: 'arctic',
		name: 'Arctic',
		label: 'ARCTIC · LEVEL 5',
		tagline: 'The final test: slippery ice, wind and sharks!',
		emoji: '🧊',
		worldW: 5100,
		theme: {
			skyTop: '#cfe8f6',
			skyBot: '#f0f9fe',
			seaTop: '#7fc4de',
			seaBot: '#3b7fa6',
			sun: 'rgba(255,255,240,.8)',
			sand1: '#7fa3bd',
			sand2: '#c6ddec',
			grass: '#f4fbff',
			ambient: 'snow',
		},
		// The finale: wider water, three sharks, gusty wind on top of the
		// all-ice kit — build shelters out of slippery blocks.
		islands: [
			{ x: 95, hw: 72 },
			{ x: 640, hw: 50 },
			{ x: 1260, hw: 45 },
			{ x: 1950, hw: 55 },
			{ x: 2650, hw: 45 },
			{ x: 3350, hw: 50 },
			{ x: 4300, hw: 45 },
			{ x: 5000, hw: 70 },
		],
		rocks: [{ x: 3700, top: 310 }],
		sharks: [
			{ x0: 720, x1: 1150 },
			{ x0: 2100, x1: 2550 },
			{ x0: 3850, x1: 4180 },
		],
		fish: [
			{ x: 1600, period: 2300, phase: 0 },
			{ x: 2900, period: 2400, phase: 0.5 },
			{ x: 4550, period: 2100, phase: 0.2 },
		],
		urchins: [],
		wind: { period: 9500, warn: 1300, gust: 1500, strength: 0.0004, dir: -1 },
		waves: null,
		current: null,
		ice: true,
		kit: { floe: 6, ice: 4, bigice: 3, barrel: 1 },
		intro: 'Slippery ice, gusty wind and sharks — land gently and hold on! ⛸️',
		winText: 'The hamster crossed the Arctic — every ocean explored! 🌍',
	},
];

/**
 * Water gaps between consecutive island tops, for tests and sanity checks.
 *
 * @param {Level} level
 * @returns {number[]}
 */
export function islandGaps(level) {
	const gaps = [];
	for (let i = 1; i < level.islands.length; i++) {
		const a = /** @type {IslandSpec} */ (level.islands[i - 1]);
		const b = /** @type {IslandSpec} */ (level.islands[i]);
		gaps.push(b.x - b.hw - (a.x + a.hw));
	}
	return gaps;
}

/**
 * Total float width of a level's kit — a rough capacity measure used by tests
 * to keep every level solvable with slack.
 *
 * @param {Level} level
 * @param {Record<ItemKind, { w?: number, r?: number }>} defs
 * @returns {number}
 */
export function kitWidth(level, defs) {
	let sum = 0;
	for (const [kind, count] of Object.entries(level.kit)) {
		const d = defs[/** @type {ItemKind} */ (kind)];
		sum += (d.w ?? /** @type {number} */ (d.r) * 2) * (count ?? 0);
	}
	return sum;
}
