import { describe, expect, it } from 'vitest';

import { ContestedLog } from '../../packages/netplay/src/events.js';

/**
 * A grab of a numbered powerup. `keyOf` is the powerup id, so two players
 * grabbing #3 are competing for the same thing.
 *
 * @typedef {{ id: number, by: number }} Grab
 */

function harness() {
	/** @type {string[]} */
	const log = [];
	let clock = 0;
	const contested = new ContestedLog({
		/** @param {Grab} g */
		apply: (g) => log.push(`apply:${g.id}:${g.by}`),
		/** @param {Grab} g */
		undo: (g) => log.push(`undo:${g.id}:${g.by}`),
		/** @param {Grab} g */
		keyOf: (g) => `powerup:${g.id}`,
		now: () => clock,
	});
	return {
		contested,
		log,
		/** @param {number} ms */
		advance(ms) {
			clock += ms;
		},
	};
}

describe('ContestedLog', () => {
	it('applies a local grab immediately, before the server has spoken', () => {
		const h = harness();
		h.contested.predict({ id: 3, by: 0 });
		expect(h.log).toEqual(['apply:3:0']);
	});

	it('confirms our own grab when our echo arrives first', () => {
		const h = harness();
		const localId = h.contested.predict({ id: 3, by: 0 });
		const outcome = h.contested.resolve({
			slot: 0,
			order: 1,
			detail: { id: 3, by: 0 },
			mine: true,
			localId,
		});
		expect(outcome).toBe('won');
		expect(h.log).toEqual(['apply:3:0']);
		expect(h.contested.winnerOf('powerup:3')).toBe(0);
	});

	it('rolls back when somebody else won the same powerup', () => {
		const h = harness();
		h.contested.predict({ id: 3, by: 0 });

		// The other player's event got the lower order, so they win.
		const outcome = h.contested.resolve({
			slot: 1,
			order: 1,
			detail: { id: 3, by: 1 },
			mine: false,
		});
		expect(outcome).toBe('lost');
		expect(h.log).toEqual(['apply:3:0', 'undo:3:0', 'apply:3:1']);
	});

	it('reports the loss when our own echo arrives after theirs', () => {
		const h = harness();
		const localId = h.contested.predict({ id: 3, by: 0 });
		h.contested.resolve({ slot: 1, order: 1, detail: { id: 3, by: 1 }, mine: false });
		h.log.length = 0;

		const outcome = h.contested.resolve({
			slot: 0,
			order: 2,
			detail: { id: 3, by: 0 },
			mine: true,
			localId,
		});
		expect(outcome).toBe('lost');
		// Already rolled back when they won; no second undo.
		expect(h.log).toEqual([]);
	});

	it('leaves an uncontested grab by another player applied', () => {
		const h = harness();
		const outcome = h.contested.resolve({
			slot: 1,
			order: 1,
			detail: { id: 9, by: 1 },
			mine: false,
		});
		expect(outcome).toBe('applied');
		expect(h.log).toEqual(['apply:9:1']);
	});

	it('ignores a late duplicate for a key already decided', () => {
		const h = harness();
		h.contested.resolve({ slot: 1, order: 1, detail: { id: 3, by: 1 }, mine: false });
		h.log.length = 0;
		const outcome = h.contested.resolve({
			slot: 2,
			order: 2,
			detail: { id: 3, by: 2 },
			mine: false,
		});
		expect(outcome).toBe('ignored');
		expect(h.log).toEqual([]);
	});

	it('does not let one player grabbing #3 disturb another grabbing #4', () => {
		const h = harness();
		h.contested.predict({ id: 4, by: 0 });
		h.contested.resolve({ slot: 1, order: 1, detail: { id: 3, by: 1 }, mine: false });
		expect(h.log).toEqual(['apply:4:0', 'apply:3:1']);
	});

	it('rolls back a prediction that never came back', () => {
		const h = harness();
		h.contested.predict({ id: 3, by: 0 });
		h.advance(10_000);
		expect(h.contested.expire()).toBe(1);
		expect(h.log).toEqual(['apply:3:0', 'undo:3:0']);
	});

	it('keeps a prediction that is merely young', () => {
		const h = harness();
		h.contested.predict({ id: 3, by: 0 });
		h.advance(100);
		expect(h.contested.expire()).toBe(0);
	});

	it('unwinds everything on a hard resync', () => {
		const h = harness();
		h.contested.predict({ id: 1, by: 0 });
		h.contested.predict({ id: 2, by: 0 });
		h.contested.reset();
		expect(h.log).toEqual(['apply:1:0', 'apply:2:0', 'undo:1:0', 'undo:2:0']);
		expect(h.contested.winnerOf('powerup:1')).toBeUndefined();
	});
});
