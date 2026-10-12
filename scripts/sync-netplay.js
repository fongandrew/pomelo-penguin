#!/usr/bin/env node
/**
 * Copy the client half of packages/netplay into each app's `src/net/`.
 *
 * Why copy rather than share: every app under public/ deploys to its own
 * Netlify site from its own directory, and the client has no bundler, so a
 * shared runtime path would break the per-domain layout. Copying also keeps
 * buildId honest — the service worker hashes exactly the bytes in the app
 * directory, so a change to the engine changes the app's build hash the same
 * way a change to its own code does. Same reasoning as the vendored
 * matter.min.js in hamster-islands.
 *
 * The copies are checked in. `--check` fails when they drift, so CI catches an
 * edit made to a generated copy instead of to the source.
 *
 * Usage:
 *   node scripts/sync-netplay.js            # write
 *   node scripts/sync-netplay.js --check    # verify, exit 1 on drift
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = 'packages/netplay/src';

/**
 * Modules the browser gets. `core.js` is server-only — shipping the room state
 * machine to clients would be dead weight in every game bundle.
 */
const CLIENT_MODULES = [
	'clock.js',
	'client.js',
	'codes.js',
	'events.js',
	'index.js',
	'owned.js',
	'pack.js',
	'protocol.js',
	'rng.js',
];

const BANNER = `// GENERATED FILE — do not edit.
// Source: packages/netplay/src/%NAME%
// Regenerate with \`npm run net:sync\`; \`npm run net:check\` fails on drift.
`;

const check = process.argv.includes('--check');

/**
 * Apps opting into multiplayer, discovered by the presence of `src/net/`. New
 * games opt in by creating that directory (an empty one is enough for the first
 * sync).
 *
 * @returns {string[]}
 */
function targets() {
	const explicit = process.argv.filter((a) => !a.startsWith('-')).slice(2);
	if (explicit.length) return explicit.map((app) => join('public', app, 'src', 'net'));

	/** @type {string[]} */
	const found = [];
	for (const entry of readdirSync('public', { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const dir = join('public', entry.name, 'src', 'net');
		if (existsSync(dir) && statSync(dir).isDirectory()) found.push(dir);
	}
	return found;
}

/**
 * @param {string} name
 * @returns {string}
 */
function render(name) {
	const body = readFileSync(join(SRC, name), 'utf8');
	return BANNER.replace('%NAME%', name) + body;
}

const dirs = targets();
if (dirs.length === 0) {
	console.log('sync-netplay: no app has a src/net/ directory yet — nothing to do');
	process.exit(0);
}

/** @type {string[]} */
const drift = [];
let written = 0;

for (const dir of dirs) {
	mkdirSync(dir, { recursive: true });
	for (const name of CLIENT_MODULES) {
		const target = join(dir, name);
		const next = render(name);
		const current = existsSync(target) ? readFileSync(target, 'utf8') : null;
		if (current === next) continue;
		if (check) {
			drift.push(target);
			continue;
		}
		writeFileSync(target, next);
		written++;
	}

	// A stale module left behind after a rename would still be precached by the
	// service worker and still importable — delete it.
	for (const name of readdirSync(dir)) {
		if (CLIENT_MODULES.includes(name)) continue;
		const stale = join(dir, name);
		if (check) drift.push(`${stale} (not part of netplay)`);
		else console.warn(`sync-netplay: unexpected file left in place: ${stale}`);
	}
}

if (check) {
	if (drift.length) {
		console.error('sync-netplay: generated copies are out of date:');
		for (const path of drift) console.error(`  ${path}`);
		console.error('\nRun `npm run net:sync` and commit the result.');
		process.exit(1);
	}
	console.log(`sync-netplay: ${dirs.length} app(s) up to date`);
} else {
	console.log(`sync-netplay: wrote ${written} file(s) across ${dirs.length} app(s)`);
}
