#!/usr/bin/env node
// Rasterize public/<app>/favicon.svg into the production favicon/app-icon set
// using headless Chromium (Playwright). Run from the REPO ROOT so
// @playwright/test resolves, and with dangerouslyDisableSandbox (Chromium +
// localhost are blocked by the default sandbox):
//
//   node .claude/skills/productionize-game/scripts/render-icons.mjs <app>
//
// Writes into public/<app>/: favicon-96x96.png, apple-touch-icon.png (180),
// icon-192.png, icon-512.png, and a PNG-embedded favicon.ico (16/32/48). Also
// drops a preview strip at $TMPDIR/<app>-icons-preview.png — open it to check
// legibility at small sizes. Optimize the PNGs afterward with:
//   node_modules/.bin/oxipng -o 4 --strip safe public/<app>/*.png

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const app = process.argv[2];
if (!app) {
	console.error('usage: render-icons.mjs <app>');
	process.exit(1);
}
const dir = `public/${app}`;
const svgPath = `${dir}/favicon.svg`;
if (!existsSync(svgPath)) {
	console.error(`render-icons: ${svgPath} not found — author the favicon.svg first`);
	process.exit(1);
}

const svg = readFileSync(svgPath, 'utf8');
const dataUrl = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');

const browser = await chromium.launch();

/** Render the SVG into a size×size transparent PNG buffer. */
async function render(size) {
	const page = await browser.newPage({
		viewport: { width: size, height: size },
		deviceScaleFactor: 1,
	});
	await page.setContent(
		`<!doctype html><html><body style="margin:0">
		 <img src="${dataUrl}" style="width:${size}px;height:${size}px;display:block">
		 </body></html>`,
		{ waitUntil: 'networkidle' },
	);
	const buf = await page.screenshot({ omitBackground: true });
	await page.close();
	return buf;
}

const targets = {
	'favicon-96x96.png': 96,
	'apple-touch-icon.png': 180,
	'icon-192.png': 192,
	'icon-512.png': 512,
};
for (const [name, size] of Object.entries(targets)) {
	const buf = await render(size);
	writeFileSync(`${dir}/${name}`, buf);
	console.log(`wrote ${name} (${size}px, ${buf.length}b)`);
}

// Build a PNG-embedded .ico from 16/32/48.
const icoSizes = [16, 32, 48];
const icoPngs = [];
for (const s of icoSizes) icoPngs.push({ size: s, png: await render(s) });

/** @param {{ size: number; png: Buffer }[]} entries */
function buildIco(entries) {
	const count = entries.length;
	const header = Buffer.alloc(6);
	header.writeUInt16LE(0, 0); // reserved
	header.writeUInt16LE(1, 2); // type: icon
	header.writeUInt16LE(count, 4);
	const directory = Buffer.alloc(16 * count);
	let offset = 6 + 16 * count;
	const bodies = [];
	entries.forEach((e, i) => {
		const b = 16 * i;
		directory.writeUInt8(e.size >= 256 ? 0 : e.size, b + 0); // width
		directory.writeUInt8(e.size >= 256 ? 0 : e.size, b + 1); // height
		directory.writeUInt8(0, b + 2); // palette count
		directory.writeUInt8(0, b + 3); // reserved
		directory.writeUInt16LE(1, b + 4); // color planes
		directory.writeUInt16LE(32, b + 6); // bits per pixel
		directory.writeUInt32LE(e.png.length, b + 8); // size of data
		directory.writeUInt32LE(offset, b + 12); // offset
		offset += e.png.length;
		bodies.push(e.png);
	});
	return Buffer.concat([header, directory, ...bodies]);
}

const ico = buildIco(icoPngs);
writeFileSync(`${dir}/favicon.ico`, ico);
console.log(`wrote favicon.ico (${ico.length}b, sizes ${icoSizes.join('/')})`);

// Preview strip for a quick visual sanity check.
const prev = await browser.newPage({ viewport: { width: 720, height: 220 } });
await prev.setContent(
	`<!doctype html><html><body style="margin:0;display:flex;gap:24px;align-items:center;justify-content:center;height:220px;background:#eee">
	 ${[512, 192, 96, 48, 32, 16].map((s) => `<img src="${dataUrl}" width="${s}" height="${s}">`).join('')}
	 </body></html>`,
	{ waitUntil: 'networkidle' },
);
const previewPath = join(tmpdir(), `${app}-icons-preview.png`);
await prev.screenshot({ path: previewPath });
await prev.close();

await browser.close();
console.log(`preview → ${previewPath}`);
