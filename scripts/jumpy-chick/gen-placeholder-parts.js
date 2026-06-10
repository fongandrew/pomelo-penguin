#!/usr/bin/env node
/**
 * Generate placeholder PNG parts for the Jumpy Chick puppet rig so the game
 * runs (and the compositing can be seen) before any real hand-drawn art exists.
 *
 *   node scripts/jumpy-chick/gen-placeholder-parts.js
 *
 * Each part is drawn in WORLD units that exactly match the rig geometry in
 * public/jumpy-chick/src/sprites.js — same box size, same pivot anchor — then
 * rasterised at AUTHOR_SCALE× for crisp edges. That makes this script the
 * drawing spec too: to replace a placeholder, export real art at the same box
 * dimensions (px = world × AUTHOR_SCALE) with the same pivot, transparent
 * background, and drop it in over the placeholder. The loader and renderer pick
 * it up with no code change.
 *
 *   part        box (world)   PNG @3×      pivot (world)   pivot meaning
 *   crab-body   36 × 32       108 × 96     (18, 20)        shell centre
 *   crab-leg    10 × 15        30 × 45      (5, 1)          hip (top centre)
 *   crab-claw   14 × 12        42 × 36      (2, 6)          wrist (inner edge)
 *
 * Dependency-free: a tiny supersampled rasteriser + a hand-rolled PNG encoder
 * (zlib is built in). Lossless oxipng via `npm run optimize:images` can squeeze
 * the output afterwards; these are tiny either way.
 */

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const AUTHOR_SCALE = 3; // PNG pixels per world unit
const SS = 4; // supersamples per output pixel, per axis (antialiasing)

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../public/jumpy-chick/assets');

// --- palette (matches the vector crab in render.js) ------------------------
const SHELL = [0xe6, 0x39, 0x46];
const SHELL_HI = [0xff, 0x6b, 0x6b];
const DARK = [0xc9, 0x28, 0x28];
const WHITE = [0xff, 0xff, 0xff];
const BLACK = [0x22, 0x22, 0x22];

// --- shape primitives (return inside-tests in WORLD coords) ----------------

/**
 * @param {number} cx
 * @param {number} cy
 * @param {number} rx
 * @param {number} ry
 * @param {number} [angle]
 * @param {number[]} [color]
 */
function ellipse(cx, cy, rx, ry, angle = 0, color = SHELL) {
	const cos = Math.cos(-angle);
	const sin = Math.sin(-angle);
	return {
		color,
		/** @param {number} x @param {number} y */
		hit(x, y) {
			const dx = x - cx;
			const dy = y - cy;
			const lx = dx * cos - dy * sin;
			const ly = dx * sin + dy * cos;
			return (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) <= 1;
		},
	};
}

/**
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {number} rad
 * @param {number[]} [color]
 */
function capsule(x1, y1, x2, y2, rad, color = DARK) {
	const vx = x2 - x1;
	const vy = y2 - y1;
	const len2 = vx * vx + vy * vy || 1;
	return {
		color,
		/** @param {number} x @param {number} y */
		hit(x, y) {
			let t = ((x - x1) * vx + (y - y1) * vy) / len2;
			t = Math.max(0, Math.min(1, t));
			const px = x1 + t * vx;
			const py = y1 + t * vy;
			const dx = x - px;
			const dy = y - py;
			return dx * dx + dy * dy <= rad * rad;
		},
	};
}

// --- rasteriser ------------------------------------------------------------

/**
 * Paint a stack of shapes (painter order, last on top) into an RGBA buffer.
 *
 * @param {number} w World width.
 * @param {number} h World height.
 * @param {{ color: number[], hit(x: number, y: number): boolean }[]} shapes
 * @returns {{ width: number, height: number, data: Buffer }}
 */
function raster(w, h, shapes) {
	const width = w * AUTHOR_SCALE;
	const height = h * AUTHOR_SCALE;
	const data = Buffer.alloc(width * height * 4);
	const samplesPerPx = SS * SS;

	for (let py = 0; py < height; py++) {
		for (let px = 0; px < width; px++) {
			let sr = 0;
			let sg = 0;
			let sb = 0;
			let cov = 0;
			for (let j = 0; j < SS; j++) {
				for (let i = 0; i < SS; i++) {
					// World coord of this subsample (pixel centre + sub-offset).
					const wx = (px + (i + 0.5) / SS) / AUTHOR_SCALE;
					const wy = (py + (j + 0.5) / SS) / AUTHOR_SCALE;
					let color = null;
					for (let s = shapes.length - 1; s >= 0; s--) {
						if (shapes[s].hit(wx, wy)) {
							color = shapes[s].color;
							break;
						}
					}
					if (color) {
						sr += color[0];
						sg += color[1];
						sb += color[2];
						cov++;
					}
				}
			}
			const idx = (py * width + px) * 4;
			if (cov > 0) {
				data[idx] = Math.round(sr / cov);
				data[idx + 1] = Math.round(sg / cov);
				data[idx + 2] = Math.round(sb / cov);
				data[idx + 3] = Math.round((cov / samplesPerPx) * 255);
			}
		}
	}
	return { width, height, data };
}

// --- PNG encoder (RGBA, no filtering) --------------------------------------

const CRC_TABLE = (() => {
	const t = new Int32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c;
	}
	return t;
})();

/** @param {Buffer} buf */
function crc32(buf) {
	let c = 0xffffffff;
	for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

/**
 * @param {string} type
 * @param {Buffer} data
 */
function chunk(type, data) {
	const typeBuf = Buffer.from(type, 'latin1');
	const len = Buffer.alloc(4);
	len.writeUInt32BE(data.length, 0);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
	return Buffer.concat([len, typeBuf, data, crc]);
}

/**
 * @param {{ width: number, height: number, data: Buffer }} img
 * @returns {Buffer}
 */
function encodePng({ width, height, data }) {
	const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8; // bit depth
	ihdr[9] = 6; // colour type RGBA
	// 10,11,12 = compression / filter / interlace = 0

	// Prefix each scanline with filter byte 0 (none).
	const stride = width * 4;
	const raw = Buffer.alloc((stride + 1) * height);
	for (let y = 0; y < height; y++) {
		raw[y * (stride + 1)] = 0;
		data.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
	}
	const idat = deflateSync(raw, { level: 9 });

	return Buffer.concat([
		sig,
		chunk('IHDR', ihdr),
		chunk('IDAT', idat),
		chunk('IEND', Buffer.alloc(0)),
	]);
}

// --- the parts -------------------------------------------------------------

/** Body: shell + highlight + two eye-stalks with eyes, baked into one drawing. */
function crabBody() {
	return raster(36, 32, [
		capsule(14, 10, 14, 4, 1.3, DARK), // left stalk
		capsule(22, 10, 22, 4, 1.3, DARK), // right stalk
		ellipse(18, 20, 16, 11, 0, SHELL), // shell
		ellipse(14, 17, 10, 6, 0, SHELL_HI), // highlight
		ellipse(14, 3, 2.6, 2.6, 0, WHITE), // left eye white
		ellipse(22, 3, 2.6, 2.6, 0, WHITE), // right eye white
		ellipse(14, 3, 1.2, 1.2, 0, BLACK), // left pupil
		ellipse(22, 3, 1.2, 1.2, 0, BLACK), // right pupil
	]);
}

/** Leg: a tapered, slightly bent limb with a little foot. Pivot at the hip. */
function crabLeg() {
	return raster(10, 15, [
		capsule(5, 1.5, 5, 8, 2.0, DARK), // upper segment
		capsule(5, 8, 3.5, 13.5, 1.7, DARK), // lower segment (bend)
		ellipse(3.5, 13.5, 2.1, 2.1, 0, DARK), // foot
	]);
}

/** Claw: an arm into a two-pincer "C". Pivot at the inner wrist. */
function crabClaw() {
	return raster(14, 12, [
		capsule(2, 6, 8, 6, 2.0, DARK), // arm
		ellipse(10, 4, 4, 2.3, -0.4, DARK), // upper pincer
		ellipse(10, 8, 4, 2.3, 0.4, DARK), // lower pincer
	]);
}

// --- write -----------------------------------------------------------------

const parts = [
	['crab-body.png', crabBody()],
	['crab-leg.png', crabLeg()],
	['crab-claw.png', crabClaw()],
];

for (const [name, img] of parts) {
	const png = encodePng(img);
	writeFileSync(join(OUT_DIR, name), png);
	console.log(`wrote ${name} (${img.width}×${img.height}px)`);
}
