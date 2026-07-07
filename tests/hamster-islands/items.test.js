import './helpers.js';

import Matter from 'matter-js';
import { describe, expect, it } from 'vitest';

import {
	ITEM_DEFS,
	ITEM_LABEL,
	itemSVG,
	spawnItem,
} from '../../public/hamster-islands/src/items.js';

/** @typedef {import('../../public/hamster-islands/src/items.js').ItemKind} ItemKind */

const KINDS = /** @type {ItemKind[]} */ (Object.keys(ITEM_DEFS));

describe('item catalog', () => {
	it('covers the same nine kinds in defs, labels, and icons', () => {
		expect(KINDS).toHaveLength(9);
		expect(Object.keys(ITEM_LABEL).sort()).toEqual([...KINDS].sort());
		for (const kind of KINDS) {
			expect(ITEM_LABEL[kind]).toBeTruthy();
			expect(itemSVG(kind)).toContain('<svg');
		}
	});

	it('gives every def a positive density and a usable size', () => {
		for (const kind of KINDS) {
			const d = ITEM_DEFS[kind];
			expect(d.density).toBeGreaterThan(0);
			if (d.shape === 'circle') expect(d.r ?? 0).toBeGreaterThan(0);
			else {
				expect(d.w ?? 0).toBeGreaterThan(0);
				expect(d.h ?? 0).toBeGreaterThan(0);
			}
		}
	});
});

describe('spawnItem', () => {
	/** @returns {import('matter-js').World} */
	const freshWorld = () => Matter.Engine.create().world;

	it('tags a plank with its game metadata and adds it to the world', () => {
		const world = freshWorld();
		const b = spawnItem(world, 'plank', 100, 200);
		expect(b.gItem).toBe(true);
		expect(b.gKind).toBe('plank');
		expect(b.gW).toBe(130);
		expect(b.gH).toBe(16);
		expect(b.gIce).toBeUndefined();
		expect(Matter.Composite.allBodies(world)).toContain(b);
	});

	it('spawns the barrel as a circle with its radius recorded', () => {
		const b = spawnItem(freshWorld(), 'barrel', 50, 50);
		expect(b.gR).toBe(24);
		expect(b.circleRadius).toBeCloseTo(24, 5);
		expect(b.gW).toBe(48);
		expect(b.gH).toBe(48);
	});

	it('makes ice slippery and wood grippy', () => {
		const world = freshWorld();
		for (const kind of /** @type {ItemKind[]} */ (['ice', 'floe', 'bigice'])) {
			const b = spawnItem(world, kind, 0, 0);
			expect(b.gIce).toBe(true);
			expect(b.friction).toBeLessThan(0.1);
		}
		for (const kind of /** @type {ItemKind[]} */ (['plank', 'short', 'slab', 'crate'])) {
			const b = spawnItem(world, kind, 0, 0);
			expect(b.gIce).toBeUndefined();
			expect(b.friction).toBeGreaterThanOrEqual(1);
		}
	});
});
