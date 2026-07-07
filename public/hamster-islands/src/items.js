/**
 * The placeable-item catalog: physical definitions, tray labels, tray icons,
 * and the spawner that turns a kind into a floating Matter body. Which kinds a
 * level actually offers is the level's `kit` (see levels.js) — the Arctic gets
 * slippery ice instead of grippy wood, and that IS the level's challenge.
 */

import { matter } from './matter.js';

/** @typedef {import('./matter.js').GameBody} GameBody */

/**
 * @typedef {'plank' | 'short' | 'slab' | 'crate' | 'bigcrate' | 'barrel' | 'ice' | 'floe' | 'bigice'} ItemKind
 */

/**
 * @typedef {object} ItemDef
 * @property {'rect' | 'circle'} shape
 * @property {number} [w]
 * @property {number} [h]
 * @property {number} [r]
 * @property {number} density
 * @property {boolean} [ice] Slippery — low friction for the hamster and for stacking.
 */

/** @type {Record<ItemKind, ItemDef>} */
export const ITEM_DEFS = {
	plank: { shape: 'rect', w: 130, h: 16, density: 0.0009 },
	short: { shape: 'rect', w: 78, h: 16, density: 0.0009 },
	slab: { shape: 'rect', w: 150, h: 20, density: 0.0011 },
	crate: { shape: 'rect', w: 48, h: 48, density: 0.0016 },
	bigcrate: { shape: 'rect', w: 66, h: 66, density: 0.0018 },
	barrel: { shape: 'circle', r: 24, density: 0.0013 },
	ice: { shape: 'rect', w: 34, h: 34, density: 0.0009, ice: true },
	floe: { shape: 'rect', w: 140, h: 18, density: 0.0008, ice: true },
	bigice: { shape: 'rect', w: 60, h: 60, density: 0.001, ice: true },
};

/** @type {Record<ItemKind, string>} */
export const ITEM_LABEL = {
	plank: 'PLANK',
	short: 'SHORT',
	slab: 'SLAB',
	crate: 'CRATE',
	bigcrate: 'BIG CRATE',
	barrel: 'BARREL',
	ice: 'ICE',
	floe: 'FLOE',
	bigice: 'BIG ICE',
};

/**
 * Inline SVG tray icon per kind (26×26).
 *
 * @param {ItemKind} kind
 * @returns {string}
 */
export function itemSVG(kind) {
	const s = 'width="26" height="26" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg"';
	switch (kind) {
		case 'plank':
			return `<svg ${s}><rect x="2" y="10.5" width="24" height="7" rx="2" fill="#caa46a" stroke="#8a6638" stroke-width="1.4"/><path d="M9 11.5V16.5M15 11.5V16.5M21 11.5V16.5" stroke="#8a6638" stroke-width="1"/></svg>`;
		case 'short':
			return `<svg ${s}><rect x="7" y="10.5" width="14" height="7" rx="2" fill="#caa46a" stroke="#8a6638" stroke-width="1.4"/><path d="M14 11.5V16.5" stroke="#8a6638" stroke-width="1"/></svg>`;
		case 'slab':
			return `<svg ${s}><rect x="1.5" y="11" width="25" height="6.5" rx="1.5" fill="#bfa06a" stroke="#8a6638" stroke-width="1.4"/><path d="M8 12V16.5M14 12V16.5M20 12V16.5" stroke="#8a6638" stroke-width="0.9"/></svg>`;
		case 'crate':
			return `<svg ${s}><rect x="6.5" y="6.5" width="15" height="15" rx="1.5" fill="#b8854a" stroke="#7c5526" stroke-width="1.7"/><path d="M7 7L21 21M21 7L7 21" stroke="#7c5526" stroke-width="1.3"/></svg>`;
		case 'bigcrate':
			return `<svg ${s}><rect x="3.5" y="3.5" width="21" height="21" rx="1.8" fill="#a9763c" stroke="#6b481f" stroke-width="1.8"/><path d="M4 4L24 24M24 4L4 24" stroke="#6b481f" stroke-width="1.4"/></svg>`;
		case 'barrel':
			return `<svg ${s}><rect x="8" y="4.5" width="12" height="19" rx="5.5" fill="#9a6b3f" stroke="#6f4a28" stroke-width="1.4"/><path d="M8 11H20M8 17H20" stroke="#c2c2c2" stroke-width="1.5"/></svg>`;
		case 'ice':
			return `<svg ${s}><rect x="7" y="7" width="14" height="14" rx="2" fill="#cfeaff" stroke="#8fbfe6" stroke-width="1.6"/><path d="M10 19L13 9" stroke="#fff" stroke-width="1.3"/></svg>`;
		case 'floe':
			return `<svg ${s}><rect x="1.5" y="10.5" width="25" height="7" rx="3" fill="#e2f3ff" stroke="#8fbfe6" stroke-width="1.4"/><path d="M7 12L9 16M18 11.5L20 16" stroke="#fff" stroke-width="1.2"/></svg>`;
		case 'bigice':
			return `<svg ${s}><rect x="4" y="4" width="20" height="20" rx="2.5" fill="#cfeaff" stroke="#8fbfe6" stroke-width="1.8"/><path d="M9 21L13 7M17 20L19 12" stroke="#fff" stroke-width="1.4"/></svg>`;
	}
}

/**
 * Spawn a floating item body into the world. Ice kinds get near-zero friction
 * so stacks slip and the hamster skates — wood gets huge friction so stacks
 * behave like LEGO for small hands.
 *
 * @param {import('matter-js').World} world
 * @param {ItemKind} kind
 * @param {number} x
 * @param {number} y
 * @returns {GameBody}
 */
export function spawnItem(world, kind, x, y) {
	const { Bodies, Body, Composite } = matter();
	const d = ITEM_DEFS[kind];
	/** @type {GameBody} */
	let b;
	if (d.shape === 'circle') {
		const r = /** @type {number} */ (d.r);
		b = Bodies.circle(x, y, r, {
			density: d.density,
			friction: 1.0,
			frictionStatic: 5,
			frictionAir: 0.02,
			restitution: 0,
		});
	} else {
		const w = /** @type {number} */ (d.w);
		const h = /** @type {number} */ (d.h);
		b = Bodies.rectangle(x, y, w, h, {
			density: d.density,
			friction: d.ice ? 0.04 : 2.0,
			frictionStatic: d.ice ? 0.1 : 15,
			frictionAir: 0.02,
			restitution: 0,
			chamfer: { radius: 2 },
		});
		Body.setInertia(b, b.inertia * 2);
	}
	b.gKind = kind;
	b.gW = d.w ?? /** @type {number} */ (d.r) * 2;
	b.gH = d.h ?? /** @type {number} */ (d.r) * 2;
	if (d.r !== undefined) b.gR = d.r;
	b.gItem = true;
	if (d.ice) b.gIce = true;
	Composite.add(world, b);
	return b;
}
