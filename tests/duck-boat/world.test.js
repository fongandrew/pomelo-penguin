import { describe, expect, it } from 'vitest';

import { SIZES } from '../../public/duck-boat/src/constants.js';
import { flowStrongOK, generateWorld, pathDist } from '../../public/duck-boat/src/world.js';

describe('generateWorld', () => {
	for (const size of /** @type {const} */ (['small', 'medium', 'large'])) {
		it(`produces a playable ${size} world`, () => {
			const world = generateWorld(1, size);
			const sz = SIZES[size];

			// grid dimensions come from the size table (shift 1 → index 0)
			expect(world.cols).toBe(sz.cols[0]);
			expect(world.rows).toBe(sz.rows[0]);
			expect(world.nodes).toHaveLength(world.cols * world.rows);

			// docks land on calm reachable edges only
			expect(world.docks.length).toBeGreaterThanOrEqual(2);
			expect(world.docks.length).toBeLessThanOrEqual(sz.docks);
			for (const d of world.docks) {
				expect(d.edge.flowSpeed).toBe(0);
				expect(world.reach.has(d.edge.a.id)).toBe(true);
				expect(world.reach.has(d.edge.b.id)).toBe(true);
			}

			// flow edges are consistently marked
			for (const e of world.edges) {
				if (e.flowSpeed) expect([1, -1]).toContain(e.flowDir);
				else expect(e.flowDir).toBe(0);
			}

			// every reachable node can reach every other without fighting a current
			expect(flowStrongOK(world.edges, world.reach, world.start.id)).toBe(true);

			// every dock is reachable from the duck's start node along the
			// canal network (pathDist returns its 900 sentinel on no-route)
			for (const d of world.docks) {
				const dist = pathDist(world, world.start.id, d.edge.a.id);
				expect(dist).not.toBe(900);
				expect(dist).toBeGreaterThanOrEqual(0);
			}
		});
	}

	it('assigns each dock a resident animal with a parcel to send', () => {
		const world = generateWorld(1, 'medium');
		for (const d of world.docks) {
			expect(d.animal.id).toBeTruthy();
			expect(d.animal.sends).toBeTruthy();
		}
	});

	it('pathDist is zero to self and symmetric-ish over an undirected net', () => {
		const world = generateWorld(1, 'small');
		const a = world.start.id;
		expect(pathDist(world, a, a)).toBe(0);
		const other = world.docks[0]?.edge.a.id ?? a;
		expect(pathDist(world, a, other)).toBeCloseTo(pathDist(world, other, a), 6);
	});
});
