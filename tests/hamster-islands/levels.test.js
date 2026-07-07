import { describe, expect, it } from 'vitest';

import { ITEM_DEFS } from '../../public/hamster-islands/src/items.js';
import { islandGaps, kitWidth, LEVELS } from '../../public/hamster-islands/src/levels.js';

/** @typedef {import('../../public/hamster-islands/src/levels.js').IslandSpec} IslandSpec */
/** @typedef {import('../../public/hamster-islands/src/items.js').ItemKind} ItemKind */

const KINDS = /** @type {ItemKind[]} */ (Object.keys(ITEM_DEFS));

describe('LEVELS roster', () => {
	it('has exactly five levels in ocean order', () => {
		expect(LEVELS.map((l) => l.id)).toEqual([
			'atlantic',
			'indian',
			'southern',
			'pacific',
			'arctic',
		]);
	});

	it('labels each level 1..5 in order', () => {
		LEVELS.forEach((level, i) => {
			expect(level.label).toContain(`LEVEL ${i + 1}`);
		});
	});
});

describe('island layout invariants', () => {
	for (const level of LEVELS) {
		describe(level.id, () => {
			it('has at least 7 islands with strictly ascending x', () => {
				expect(level.islands.length).toBeGreaterThanOrEqual(7);
				for (let i = 1; i < level.islands.length; i++) {
					const a = /** @type {IslandSpec} */ (level.islands[i - 1]);
					const b = /** @type {IslandSpec} */ (level.islands[i]);
					expect(b.x).toBeGreaterThan(a.x);
				}
			});

			it('fits every island inside a wide-enough world', () => {
				expect(level.worldW).toBeGreaterThanOrEqual(3800);
				const last = /** @type {IslandSpec} */ (level.islands[level.islands.length - 1]);
				expect(last.x + last.hw).toBeLessThanOrEqual(level.worldW);
				const first = /** @type {IslandSpec} */ (level.islands[0]);
				expect(first.x - first.hw).toBeGreaterThanOrEqual(0);
			});

			it('keeps the start and finish islands hazard-free', () => {
				const first = /** @type {IslandSpec} */ (level.islands[0]);
				const last = /** @type {IslandSpec} */ (level.islands[level.islands.length - 1]);
				for (const isle of [first, last]) {
					expect(isle.crab).toBeUndefined();
					expect(isle.volcano).toBeUndefined();
				}
			});

			it('has only jumpable water gaps', () => {
				for (const gap of islandGaps(level)) {
					expect(gap).toBeGreaterThan(0);
					expect(gap).toBeLessThanOrEqual(950);
				}
			});

			it('ships a kit wide enough to bridge the biggest gap with slack', () => {
				const maxGap = Math.max(...islandGaps(level));
				expect(kitWidth(level, ITEM_DEFS)).toBeGreaterThanOrEqual(maxGap * 1.05);
			});

			it('lists only valid item kinds with positive counts in the kit', () => {
				const entries = Object.entries(level.kit);
				expect(entries.length).toBeGreaterThan(0);
				for (const [kind, count] of entries) {
					expect(KINDS).toContain(kind);
					expect(count ?? 0).toBeGreaterThan(0);
				}
			});

			it('places every hazard inside the world', () => {
				for (const rock of level.rocks) {
					expect(rock.x).toBeGreaterThan(0);
					expect(rock.x).toBeLessThan(level.worldW);
				}
				for (const u of level.urchins) {
					expect(u.x).toBeGreaterThan(0);
					expect(u.x).toBeLessThan(level.worldW);
				}
				for (const s of level.sharks) {
					expect(s.x0).toBeLessThan(s.x1);
					expect(s.x0).toBeGreaterThan(0);
					expect(s.x1).toBeLessThan(level.worldW);
				}
				for (const f of level.fish) {
					expect(f.x).toBeGreaterThan(0);
					expect(f.x).toBeLessThan(level.worldW);
					expect(f.period).toBeGreaterThan(0);
				}
			});
		});
	}
});

describe('level signature quirks', () => {
	it('puts volcanoes on the Pacific and nowhere else', () => {
		for (const level of LEVELS) {
			const hasVolcano = level.islands.some((isle) => isle.volcano);
			expect(hasVolcano).toBe(level.id === 'pacific');
		}
	});

	it('makes only the Arctic icy', () => {
		for (const level of LEVELS) {
			expect(level.ice).toBe(level.id === 'arctic');
		}
	});

	it('gives the Arctic an all-ice kit (plus the barrel)', () => {
		const arctic = /** @type {import('../../public/hamster-islands/src/levels.js').Level} */ (
			LEVELS.find((l) => l.id === 'arctic')
		);
		for (const kind of /** @type {ItemKind[]} */ (Object.keys(arctic.kit))) {
			if (kind === 'barrel') continue;
			expect(ITEM_DEFS[kind].ice).toBe(true);
		}
	});
});
