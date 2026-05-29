/**
 * Asset loader. Preloads images listed in `ASSET_LIST` and exposes a registry
 * of loaded `HTMLImageElement`s. Failed loads (404, decode error) drop out
 * silently so the renderer can fall back to its emoji placeholder — art is
 * incorporated piecemeal and partial coverage must stay playable.
 *
 * Naming: keys are short logical names (`lobster-1`, not `./...`).
 * The loaded image's path is an implementation detail of the manifest below.
 */

/**
 * @typedef {object} AssetRegistry
 * @property {(name: string) => HTMLImageElement | null} get
 * @property {(name: string) => boolean} has
 * @property {Set<string>} missing  Names that failed to load — useful for tests / debug.
 */

/** @type {Record<string, string>} */
const ASSET_LIST = {
	'lobster-1': './assets/lobster-1.png',
	'lobster-2': './assets/lobster-2.png',
	'sharky-1': './assets/sharky-1.png',
	'sharky-2': './assets/sharky-2.png',
	'sharky-3': './assets/sharky-3.png',
};

/**
 * Preload all assets in parallel. Resolves once every load has either
 * succeeded or failed — never rejects.
 *
 * @returns {Promise<AssetRegistry>}
 */
export function loadAssets() {
	/** @type {Map<string, HTMLImageElement>} */
	const loaded = new Map();
	/** @type {Set<string>} */
	const missing = new Set();

	const promises = Object.entries(ASSET_LIST).map(
		([name, src]) =>
			new Promise((resolve) => {
				const img = new Image();
				img.onload = () => {
					loaded.set(name, img);
					resolve(undefined);
				};
				img.onerror = () => {
					missing.add(name);
					resolve(undefined);
				};
				img.src = src;
			}),
	);

	return Promise.all(promises).then(() => ({
		get: (name) => loaded.get(name) ?? null,
		has: (name) => loaded.has(name),
		missing,
	}));
}

/** Empty registry — used before `loadAssets` resolves and in tests. */
export function emptyAssetRegistry() {
	/** @type {AssetRegistry} */
	const reg = {
		get: () => null,
		has: () => false,
		missing: new Set(),
	};
	return reg;
}
