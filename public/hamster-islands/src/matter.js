/**
 * Typed access to the Matter.js UMD global. The vendored build at
 * ../vendor/matter.min.js is loaded by index.html as a classic script before
 * the module graph runs (UMD can't be imported as an ES module), so the global
 * is guaranteed in the browser. Unit tests assign `globalThis.Matter` from the
 * matter-js devDependency instead — the lookup is deferred to call time so
 * module evaluation order doesn't matter there.
 */

/** @typedef {import('matter-js').Body} MatterBody */

/**
 * Extra fields this game hangs off Matter bodies. `gItem` marks a
 * player-placed item (draggable, buoyant); `gIsland` is the island index for
 * checkpoint tracking.
 *
 * @typedef {MatterBody & {
 * 	gKind?: import('./items.js').ItemKind,
 * 	gItem?: boolean,
 * 	gW?: number,
 * 	gH?: number,
 * 	gR?: number,
 * 	gIce?: boolean,
 * 	gRock?: boolean,
 * 	gUrchin?: boolean,
 * 	gIsland?: number,
 * 	gFinish?: boolean,
 * }} GameBody
 */

/** @returns {typeof import('matter-js')} */
export function matter() {
	const g = /** @type {{ Matter?: typeof import('matter-js') }} */ (globalThis);
	if (!g.Matter) throw new Error('hamster-islands: Matter global not loaded');
	return g.Matter;
}
