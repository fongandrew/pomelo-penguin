/**
 * Hand-drawn side-view bunnies. One parametric renderer covers every rabbit
 * type and outfit from the changing station; `(x, y)` is the point between
 * the feet on the ground, and the bunny faces right unless `facing` is -1.
 * Looks are cosmetic only — every bunny jumps exactly the same.
 */

/** @typedef {'snow' | 'cocoa' | 'smoky' | 'ginger' | 'lop' | 'spotty'} RabbitType */
/** @typedef {'none' | 'tee' | 'dress' | 'overalls' | 'cape' | 'scarf'} Outfit */

/**
 * @typedef {object} Look
 * @property {RabbitType} type
 * @property {Outfit} outfit
 */

/**
 * @typedef {object} RabbitSpec
 * @property {string} name
 * @property {string} fur
 * @property {string} belly
 * @property {string} inner Inner-ear pink.
 * @property {'up' | 'lop'} ears
 * @property {string} [patch] Dutch-style patches over the eye/ear and rump.
 */

/** @type {Record<RabbitType, RabbitSpec>} */
export const RABBITS = {
	snow: { name: 'Snowy', fur: '#f7f4f0', belly: '#ffffff', inner: '#f4b4c4', ears: 'up' },
	cocoa: { name: 'Cocoa', fur: '#9b6a45', belly: '#e9d3bb', inner: '#e6a7a0', ears: 'up' },
	smoky: { name: 'Smoky', fur: '#8d93a0', belly: '#dfe1e7', inner: '#eab3c0', ears: 'up' },
	ginger: { name: 'Ginger', fur: '#e59a52', belly: '#fbe3c8', inner: '#f3b39f', ears: 'up' },
	lop: { name: 'Lop', fur: '#e8d3b0', belly: '#fbf1df', inner: '#efbfae', ears: 'lop' },
	spotty: {
		name: 'Spotty',
		fur: '#f7f4f0',
		belly: '#ffffff',
		inner: '#f4b4c4',
		ears: 'up',
		patch: '#3b3438',
	},
};

/** @type {Record<Outfit, { name: string, color: string, trim: string }>} */
export const OUTFITS = {
	none: { name: 'No clothes', color: '', trim: '' },
	tee: { name: 'T-shirt', color: '#4aa3df', trim: '#2f7fb4' },
	dress: { name: 'Dress', color: '#e86fa5', trim: '#c94d86' },
	overalls: { name: 'Overalls', color: '#3f6fb5', trim: '#f2c230' },
	cape: { name: 'Cape', color: '#d64545', trim: '#a52f2f' },
	scarf: { name: 'Scarf', color: '#f2c230', trim: '#d64545' },
};

export const RABBIT_IDS = /** @type {RabbitType[]} */ (Object.keys(RABBITS));
export const OUTFIT_IDS = /** @type {Outfit[]} */ (Object.keys(OUTFITS));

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
 * @property {number} [crouch] 0..1 — charging a jump.
 * @property {number} [vy] Vertical speed (px/s) while airborne, for ear/body stretch.
 * @property {boolean} [air]
 * @property {boolean} [hurt] Dizzy face.
 * @property {number} [t] Animation clock (ms).
 * @property {number} [scale]
 */

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {Look} look
 * @param {PoseOpts} [opts]
 */
export function drawBunny(ctx, x, y, look, opts = {}) {
	const spec = RABBITS[look.type];
	const outfit = OUTFITS[look.outfit];
	const facing = opts.facing ?? 1;
	const crouch = opts.crouch ?? 0;
	const vy = opts.vy ?? 0;
	const air = opts.air ?? false;
	const t = opts.t ?? 0;
	const scale = opts.scale ?? 1;
	const stretch = air ? Math.max(-0.12, Math.min(0.12, -vy / 6000)) : 0;
	const sy = (1 - crouch * 0.2 + stretch) * scale;
	const sx = (1 + crouch * 0.1 - stretch * 0.5) * scale;

	ctx.save();
	ctx.translate(x, y);
	ctx.scale(sx * facing, sy);
	ctx.lineJoin = 'round';
	ctx.lineCap = 'round';
	const line = 'rgba(60,40,30,.55)';
	ctx.lineWidth = 1.4;

	// The cape hangs from the shoulders and fans out behind the back; its
	// collar is drawn over the body further down.
	if (look.outfit === 'cape') {
		const flap = Math.sin(t / 140) * 3 + (air ? 8 : 0);
		const lift = air ? 8 : 0;
		ctx.fillStyle = outfit.color;
		ctx.strokeStyle = outfit.trim;
		ctx.beginPath();
		ctx.moveTo(6, -29);
		ctx.quadraticCurveTo(-14, -34, -26 - flap, -10 - lift);
		ctx.quadraticCurveTo(-29 - flap, -3 - lift, -24 - flap, -1 - lift);
		ctx.quadraticCurveTo(-18, -4, -10, -4);
		ctx.quadraticCurveTo(-6, -18, 6, -25);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
	}

	// Back foot (long bunny foot) + tail.
	ctx.fillStyle = shade(spec.fur, -0.12);
	ctx.strokeStyle = line;
	ctx.beginPath();
	ctx.ellipse(air ? -12 : -6, air ? -6 : -3, 11, 4.5, air ? 0.5 : 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = spec.belly;
	ctx.beginPath();
	ctx.arc(-16, -15, 6.5, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();

	// Body.
	ctx.fillStyle = spec.fur;
	ctx.beginPath();
	ctx.ellipse(-2, -16, 14.5, 14, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
	if (spec.patch) {
		ctx.save();
		ctx.beginPath();
		ctx.ellipse(-2, -16, 14.5, 14, 0, 0, Math.PI * 2);
		ctx.clip();
		ctx.fillStyle = spec.patch;
		ctx.fillRect(-20, -32, 13, 32);
		ctx.restore();
	}
	ctx.fillStyle = spec.belly;
	ctx.beginPath();
	ctx.ellipse(5, -13, 7, 9, 0.2, 0, Math.PI * 2);
	ctx.fill();

	drawOutfit(ctx, look);

	// Front foot + arm.
	ctx.strokeStyle = line;
	ctx.fillStyle = shade(spec.fur, -0.06);
	ctx.beginPath();
	ctx.ellipse(air ? 10 : 8, air ? -5 : -2.5, 7, 3.6, air ? -0.4 : 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = spec.fur;
	ctx.beginPath();
	ctx.ellipse(8, -17, 3.6, 6.5, air ? -0.9 : -0.3, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();

	// Head.
	const hx = 6;
	const hy = -35;
	drawEars(ctx, spec, hx, hy, air ? vy : 0, t, line);
	ctx.fillStyle = spec.fur;
	ctx.strokeStyle = line;
	ctx.beginPath();
	ctx.arc(hx, hy, 12, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
	if (spec.patch) {
		ctx.save();
		ctx.beginPath();
		ctx.arc(hx, hy, 12, 0, Math.PI * 2);
		ctx.clip();
		ctx.fillStyle = spec.patch;
		ctx.beginPath();
		ctx.ellipse(hx + 3, hy - 4, 7, 6, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillRect(hx - 14, hy - 14, 10, 28);
		ctx.restore();
	}
	// Muzzle.
	ctx.fillStyle = spec.belly;
	ctx.beginPath();
	ctx.ellipse(hx + 8, hy + 4, 5.5, 4.5, 0, 0, Math.PI * 2);
	ctx.fill();
	// Eye.
	if (opts.hurt) {
		ctx.strokeStyle = '#2b2026';
		ctx.lineWidth = 1.6;
		ctx.beginPath();
		ctx.moveTo(hx + 3, hy - 5);
		ctx.lineTo(hx + 8, hy);
		ctx.moveTo(hx + 8, hy - 5);
		ctx.lineTo(hx + 3, hy);
		ctx.stroke();
	} else {
		ctx.fillStyle = '#2b2026';
		ctx.beginPath();
		ctx.ellipse(hx + 5.5, hy - 2.5, 2.4, 2.9, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = '#fff';
		ctx.beginPath();
		ctx.arc(hx + 6.3, hy - 3.6, 0.9, 0, Math.PI * 2);
		ctx.fill();
	}
	// Nose, mouth, blush.
	ctx.fillStyle = '#e88aa0';
	ctx.beginPath();
	ctx.ellipse(hx + 12.6, hy + 1.6, 1.8, 1.4, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.strokeStyle = 'rgba(60,40,30,.7)';
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(hx + 12.4, hy + 3);
	ctx.quadraticCurveTo(hx + 11, hy + 6.5, hx + 8.5, hy + 5.5);
	ctx.stroke();
	ctx.fillStyle = 'rgba(240,120,140,.35)';
	ctx.beginPath();
	ctx.ellipse(hx + 3, hy + 3, 3, 2, 0, 0, Math.PI * 2);
	ctx.fill();

	if (look.outfit === 'cape') {
		ctx.fillStyle = outfit.color;
		ctx.strokeStyle = outfit.trim;
		ctx.lineWidth = 1.4;
		ctx.beginPath();
		ctx.ellipse(2, -26, 9, 3.2, 0.15, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
		ctx.fillStyle = '#f2c230';
		ctx.beginPath();
		ctx.arc(9, -25, 2.2, 0, Math.PI * 2);
		ctx.fill();
	}

	if (look.outfit === 'scarf') {
		ctx.fillStyle = outfit.color;
		ctx.strokeStyle = outfit.trim;
		ctx.lineWidth = 1.4;
		ctx.beginPath();
		ctx.ellipse(3, -25, 11, 4, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
		const tail = Math.sin(t / 120) * 2 + (air ? 4 : 0);
		ctx.beginPath();
		ctx.moveTo(-6, -26);
		ctx.lineTo(-17 - tail, -21);
		ctx.lineTo(-15 - tail, -16);
		ctx.lineTo(-4, -23);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
	}

	ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {RabbitSpec} spec
 * @param {number} hx
 * @param {number} hy
 * @param {number} vy
 * @param {number} t
 * @param {string} line
 */
function drawEars(ctx, spec, hx, hy, vy, t, line) {
	// Ears trail upward on the way down and flop back on the way up.
	const lag = Math.max(-0.35, Math.min(0.35, vy / 2400));
	const wiggle = Math.sin(t / 400) * 0.04;
	ctx.strokeStyle = line;
	ctx.lineWidth = 1.4;
	if (spec.ears === 'lop') {
		for (const [dx, rot] of /** @type {[number, number][]} */ ([
			[-4, 0.25],
			[-1, 0.1],
		])) {
			ctx.save();
			ctx.translate(hx + dx, hy - 6);
			ctx.rotate(rot - lag * 0.5 + wiggle);
			ctx.fillStyle = shade(spec.fur, -0.1);
			ctx.beginPath();
			ctx.ellipse(-3, 12, 5, 13, 0.2, 0, Math.PI * 2);
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		}
		return;
	}
	for (const [dx, rot, ear] of /** @type {[number, number, string][]} */ ([
		[-3, -0.42, spec.patch ?? shade(spec.fur, -0.08)],
		[2, -0.18, spec.patch ?? spec.fur],
	])) {
		ctx.save();
		ctx.translate(hx + dx, hy - 8);
		ctx.rotate(rot - lag + wiggle);
		ctx.fillStyle = ear;
		ctx.beginPath();
		ctx.ellipse(0, -13, 5, 14, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
		ctx.fillStyle = spec.inner;
		ctx.beginPath();
		ctx.ellipse(0.6, -12, 2.4, 10, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();
	}
}

/**
 * Clothes that sit on the body (the cape and scarf are drawn separately).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Look} look
 */
function drawOutfit(ctx, look) {
	const o = OUTFITS[look.outfit];
	ctx.save();
	ctx.beginPath();
	ctx.ellipse(-2, -16, 14.5, 14, 0, 0, Math.PI * 2);
	ctx.clip();
	ctx.fillStyle = o.color;
	ctx.strokeStyle = o.trim;
	ctx.lineWidth = 2;
	switch (look.outfit) {
		case 'tee':
			ctx.fillRect(-18, -31, 34, 18);
			ctx.beginPath();
			ctx.moveTo(-18, -13);
			ctx.lineTo(16, -13);
			ctx.stroke();
			break;
		case 'dress':
			ctx.beginPath();
			ctx.moveTo(-10, -31);
			ctx.lineTo(8, -31);
			ctx.lineTo(16, 0);
			ctx.lineTo(-20, 0);
			ctx.closePath();
			ctx.fill();
			ctx.fillStyle = '#fff';
			for (const [dx, dy] of [
				[-8, -8],
				[2, -14],
				[8, -5],
				[-4, -22],
			]) {
				ctx.beginPath();
				ctx.arc(
					/** @type {number} */ (dx),
					/** @type {number} */ (dy),
					1.6,
					0,
					Math.PI * 2,
				);
				ctx.fill();
			}
			break;
		case 'overalls':
			ctx.fillRect(-18, -16, 34, 18);
			ctx.fillRect(-2, -24, 12, 9);
			ctx.strokeStyle = o.color;
			ctx.lineWidth = 3;
			ctx.beginPath();
			ctx.moveTo(-2, -24);
			ctx.lineTo(-6, -31);
			ctx.moveTo(9, -24);
			ctx.lineTo(10, -31);
			ctx.stroke();
			ctx.fillStyle = o.trim;
			ctx.beginPath();
			ctx.arc(0, -22, 1.6, 0, Math.PI * 2);
			ctx.arc(8, -22, 1.6, 0, Math.PI * 2);
			ctx.fill();
			break;
		default:
			break;
	}
	ctx.restore();
}

/**
 * Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour.
 *
 * @param {string} hex
 * @param {number} amt
 */
export function shade(hex, amt) {
	const n = parseInt(hex.slice(1), 16);
	const f = (/** @type {number} */ c) =>
		Math.round(Math.max(0, Math.min(255, amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
	const r = f((n >> 16) & 255);
	const g = f((n >> 8) & 255);
	const b = f(n & 255);
	return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
