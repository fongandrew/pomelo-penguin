#!/usr/bin/env node
// Smoke-test a running game in headless Chromium: load the URL, wait for the
// window.__game hook, report any console errors / page errors, and save a
// screenshot. Run from the REPO ROOT (so @playwright/test resolves) with
// dangerouslyDisableSandbox. Start a server first, e.g.:
//
//   (npx serve public/<app> -l 3099 &)   # or `serve dist/<app>` to test the
//                                          # minified build
//   node .claude/skills/productionize-game/scripts/verify-game.mjs http://localhost:3099/
//
// Optional second arg: viewport as WxH (default 420x760). The screenshot lands
// at $TMPDIR/verify-game.png — open it to eyeball the render.

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const url = process.argv[2];
if (!url) {
	console.error('usage: verify-game.mjs <url> [WxH]');
	process.exit(1);
}
const [w, h] = (process.argv[3] || '420x760').split('x').map(Number);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: w || 420, height: h || 760 } });

/** @type {string[]} */
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

await page.goto(url, { waitUntil: 'networkidle' });

let hookLive = false;
try {
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined', {
		timeout: 5000,
	});
	hookLive = true;
} catch {
	errors.push('window.__game hook never appeared');
}

const shot = join(tmpdir(), 'verify-game.png');
await page.screenshot({ path: shot });
await browser.close();

console.log(`__game hook: ${hookLive ? 'live' : 'MISSING'}`);
console.log(`screenshot → ${shot}`);
console.log(`errors: ${errors.length ? '\n - ' + errors.join('\n - ') : 'none'}`);
process.exit(errors.length ? 1 : 0);
