/**
 * The hand-drawn bunnies. Each rabbit type and each outfit is one PNG layer
 * on a shared canvas (see docs/rabbit-race/art/), so a look is just the
 * rabbit sprite with its outfit sprite drawn on top at the same spot.
 * `(x, y)` is the point between the feet on the ground; the art faces right
 * and is mirrored for `facing` -1. Squash, stretch and tilt come from canvas
 * transforms. Looks are cosmetic only — every bunny jumps exactly the same.
 */

/** @typedef {'white' | 'brown' | 'patches'} RabbitType */
/** @typedef {'none' | 'outfit1' | 'outfit2' | 'outfit3' | 'outfit4' | 'outfit5' | 'outfit6'} Outfit */

/**
 * @typedef {object} Look
 * @property {RabbitType} type
 * @property {Outfit} outfit
 */

/** @type {Record<RabbitType, { name: string, fur: string }>} */
export const RABBITS = {
	white: { name: 'Snowy', fur: '#f4f1ec' },
	brown: { name: 'Cocoa', fur: '#6e3510' },
	patches: { name: 'Patches', fur: '#8a5a3a' },
};

/** @type {Record<Outfit, { name: string }>} */
export const OUTFITS = {
	none: { name: 'No clothes' },
	outfit1: { name: 'Sun hat' },
	outfit2: { name: 'Bow tie' },
	outfit3: { name: 'Two piece' },
	outfit4: { name: 'Pink bow' },
	outfit5: { name: 'Ball cap' },
	outfit6: { name: 'Mushroom' },
};

export const RABBIT_IDS = /** @type {RabbitType[]} */ (Object.keys(RABBITS));
export const OUTFIT_IDS = /** @type {Outfit[]} */ (Object.keys(OUTFITS));

/** @type {Look} */
export const DEFAULT_LOOK = { type: 'white', outfit: 'outfit1' };

/**
 * Sprite sheet geometry, in source px (all layers share it): image size, the
 * ground point between the feet, and the world px per source px.
 */
export const SPRITE_W = 269;
export const SPRITE_H = 351;
export const ANCHOR_X = 118;
export const FEET_Y = 344;
export const SPRITE_SCALE = 0.26;

/** Ear tip to toes in world px — for placing name tags and the held carrot. */
export const BUNNY_TALL = Math.round(FEET_Y * SPRITE_SCALE);

/**
 * Decoded sprite images, keyed by file name. A load cache (not game state):
 * images start loading on first use and draw once they're ready.
 *
 * @type {Map<string, HTMLImageElement>}
 */
const images = new Map();

/**
 * @param {string} name
 * @returns {HTMLImageElement}
 */
function sprite(name) {
	let img = images.get(name);
	if (!img) {
		img = new Image();
		img.decoding = 'async';
		img.src = new URL(`../assets/${name}.png`, import.meta.url).href;
		images.set(name, img);
	}
	return img;
}

/**
 * @param {HTMLImageElement} img
 */
function ready(img) {
	return img.complete && img.naturalWidth > 0;
}

/**
 * Start loading every layer; resolves when all have loaded (or failed).
 *
 * @returns {Promise<void>}
 */
export function loadSprites() {
	const names = [
		...RABBIT_IDS.map((t) => `rabbit-${t}`),
		...OUTFIT_IDS.filter((o) => o !== 'none'),
	];
	return Promise.all(
		names.map((n) => {
			const img = sprite(n);
			if (img.complete) return Promise.resolve();
			return new Promise((resolve) => {
				img.addEventListener('load', () => resolve(undefined), { once: true });
				img.addEventListener('error', () => resolve(undefined), { once: true });
			});
		}),
	).then(() => {});
}

/**
 * @param {unknown} v
 * @returns {Look | null}
 */
export function parseLook(v) {
	if (!v || typeof v !== 'object') return null;
	const o = /** @type {Record<string, unknown>} */ (v);
	const type = /** @type {RabbitType} */ (o['type']);
	const outfit = /** @type {Outfit} */ (o['outfit']);
	if (!RABBIT_IDS.includes(type) || !OUTFIT_IDS.includes(outfit)) return null;
	return { type, outfit };
}

/**
 * @typedef {object} PoseOpts
 * @property {number} [facing] -1 faces left.
 * @property {number} [crouch] 0..1 — charging a jump (or the squash after landing).
 * @property {number} [vy] Vertical speed (px/s) while airborne, for the tilt.
 * @property {boolean} [air]
 * @property {boolean} [hurt] Dizzy wobble.
 * @property {number} [t] Animation clock (ms).
 * @property {number} [scale] Extra scale on top of the world size (previews).
 */

/**
 * The squash/stretch/tilt for a pose: scale factors about the feet and a
 * rotation (radians, clockwise) about the middle of the body.
 *
 * @param {PoseOpts} opts
 */
export function poseTransform(opts) {
	const crouch = opts.crouch ?? 0;
	const vy = opts.vy ?? 0;
	const t = opts.t ?? 0;
	const facing = opts.facing ?? 1;
	const stretch = opts.air ? Math.max(-0.1, Math.min(0.1, -vy / 7000)) : 0;
	const breathe = opts.air || crouch ? 0 : Math.sin(t / 320) * 0.015;
	let rot = 0;
	// Nose up on the way up, nose down on the way down.
	if (opts.air) rot = facing * Math.max(-0.3, Math.min(0.3, vy / 2600));
	if (opts.hurt) rot = Math.sin(t / 55) * 0.3;
	return {
		sx: 1 + crouch * 0.08 - stretch * 0.5,
		sy: 1 - crouch * 0.16 + stretch + breathe,
		rot,
	};
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {Look} look
 * @param {PoseOpts} [opts]
 */
export function drawBunny(ctx, x, y, look, opts = {}) {
	const body = sprite(`rabbit-${look.type}`);
	const outfit = look.outfit === 'none' ? null : sprite(look.outfit);
	if (!ready(body)) return;
	const k = SPRITE_SCALE * (opts.scale ?? 1);
	const { sx, sy, rot } = poseTransform(opts);
	const mid = (FEET_Y * k) / 2;
	ctx.save();
	ctx.translate(x, y - mid);
	ctx.rotate(rot);
	ctx.translate(0, mid);
	ctx.scale(sx * (opts.facing ?? 1), sy);
	const dx = -ANCHOR_X * k;
	const dy = -FEET_Y * k;
	const dw = SPRITE_W * k;
	const dh = SPRITE_H * k;
	ctx.drawImage(body, dx, dy, dw, dh);
	if (outfit && ready(outfit)) ctx.drawImage(outfit, dx, dy, dw, dh);
	ctx.restore();
}
