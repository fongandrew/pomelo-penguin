import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createInputController } from '../../public/cheese-quest/src/input.js';
import { createInitialState } from '../../public/cheese-quest/src/world.js';

describe('input controller', () => {
	let now = 1000;
	beforeEach(() => {
		now = 1000;
		vi.spyOn(performance, 'now').mockImplementation(() => now);
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('press in current facing direction queues a tap-step (no rotation)', () => {
		const state = createInitialState(); // facing right by default
		const input = createInputController(state);
		input.pressDirection('right');
		expect(state.lobster.facing).toBe('right'); // unchanged
		expect(input.consumeTapMove()).toBe('right');
		expect(input.consumeTapMove()).toBe(null); // consumed
	});

	it('press in a different direction rotates immediately, no tap queued', () => {
		const state = createInitialState();
		const input = createInputController(state);
		input.pressDirection('down');
		expect(state.lobster.facing).toBe('down');
		expect(input.consumeTapMove()).toBe(null);
	});

	it('OS key-repeat (re-press of a held key) is ignored', () => {
		const state = createInitialState();
		const input = createInputController(state);
		input.pressDirection('down'); // sets facing, no queue
		expect(state.lobster.facing).toBe('down');
		input.pressDirection('down'); // re-press while held — should no-op
		expect(input.consumeTapMove()).toBe(null);
	});

	it('release clears the held key', () => {
		const state = createInitialState();
		const input = createInputController(state);
		input.pressDirection('right');
		now += 200;
		expect(input.getMoveDirection(now)).toBe('right'); // past 80ms threshold
		input.releaseDirection('right');
		expect(input.getMoveDirection(now)).toBe(null);
	});

	it('getMoveDirection returns null until threshold elapses', () => {
		const state = createInitialState(); // tapThresholdMs = 80
		const input = createInputController(state);
		input.pressDirection('right');
		expect(input.getMoveDirection(now + 50)).toBe(null);
		expect(input.getMoveDirection(now + 80)).toBe('right');
		expect(input.getMoveDirection(now + 200)).toBe('right');
	});

	it('with two held past-threshold keys, the most recently pressed wins', () => {
		const state = createInitialState();
		const input = createInputController(state);
		input.pressDirection('right');
		now += 100;
		input.pressDirection('down');
		now += 100; // both past threshold; down was pressed more recently
		expect(input.getMoveDirection(now)).toBe('down');
	});

	it('pressAttack queues; consumeAttack returns and clears', () => {
		const state = createInitialState();
		const input = createInputController(state);
		expect(input.consumeAttack()).toBe(false);
		input.pressAttack();
		expect(input.consumeAttack()).toBe(true);
		expect(input.consumeAttack()).toBe(false);
	});

	it('releaseAll clears every held key (used on window blur)', () => {
		const state = createInitialState();
		const input = createInputController(state);
		input.pressDirection('right');
		input.pressDirection('down');
		expect(input.isHeld()).toBe(true);
		input.releaseAll();
		expect(input.isHeld()).toBe(false);
		expect(input.getMoveDirection(now + 1000)).toBe(null);
	});

	it('threshold honors live state.tapThresholdMs (slider tunable)', () => {
		const state = createInitialState();
		const input = createInputController(state);
		input.pressDirection('right');
		state.tapThresholdMs = 200;
		expect(input.getMoveDirection(now + 100)).toBe(null);
		expect(input.getMoveDirection(now + 250)).toBe('right');
	});
});
