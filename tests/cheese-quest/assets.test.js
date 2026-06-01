import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { emptyAssetRegistry, loadAssets } from '../../public/cheese-quest/src/assets.js';

/**
 * Stub the global `Image` so loadAssets resolves deterministically. Each
 * instance fires `onload` for sources in `okSources` and `onerror` otherwise,
 * on a microtask so the test can `await` the loader.
 *
 * @param {Set<string>} okSources
 */
function stubImage(okSources) {
	class StubImage {
		constructor() {
			/** @type {(() => void) | null} */
			this.onload = null;
			/** @type {(() => void) | null} */
			this.onerror = null;
			this._src = '';
		}
		set src(value) {
			this._src = value;
			queueMicrotask(() => {
				if (okSources.has(value)) this.onload?.();
				else this.onerror?.();
			});
		}
		get src() {
			return this._src;
		}
	}
	const original = globalThis.Image;
	globalThis.Image = /** @type {any} */ (StubImage);
	return () => {
		globalThis.Image = original;
	};
}

describe('assets', () => {
	let restore = () => {};
	afterEach(() => restore());

	it('emptyAssetRegistry returns no images', () => {
		const reg = emptyAssetRegistry();
		expect(reg.get('lobster-1')).toBeNull();
		expect(reg.has('lobster-1')).toBe(false);
		expect(reg.missing.size).toBe(0);
	});

	describe('loadAssets', () => {
		beforeEach(() => {
			restore = () => {};
		});

		it('resolves with all images that loaded successfully', async () => {
			restore = stubImage(
				new Set([
					'./assets/lobster-1.png',
					'./assets/lobster-2.png',
					'./assets/sharky-1.png',
					'./assets/sharky-2.png',
					'./assets/sharky-3.png',
				]),
			);
			const reg = await loadAssets();
			expect(reg.has('lobster-1')).toBe(true);
			expect(reg.has('lobster-2')).toBe(true);
			expect(reg.has('sharky-1')).toBe(true);
			expect(reg.missing.size).toBe(0);
		});

		it('records misses without rejecting', async () => {
			restore = stubImage(new Set(['./assets/lobster-1.png']));
			const reg = await loadAssets();
			expect(reg.has('lobster-1')).toBe(true);
			expect(reg.has('lobster-2')).toBe(false);
			expect(reg.missing.has('lobster-2')).toBe(true);
		});

		it('returns an empty registry when every load fails', async () => {
			restore = stubImage(new Set());
			const reg = await loadAssets();
			expect(reg.get('lobster-1')).toBeNull();
			expect(reg.get('lobster-2')).toBeNull();
			expect(reg.missing.size).toBeGreaterThanOrEqual(2);
		});
	});
});
