#!/usr/bin/env node
// Regenerates the app's sw.js `PRECACHE` array from a walk of the app dir,
// then stamps `const VERSION = '<hash>'` with a sha256 of the same content
// (excluding sw.js itself, dotfiles, and .DS_Store). Run from each
// `deploy:<app>` script so the SW cache key changes iff the bundle does.
//
// That same hash is written to `version.json` as the multiplayer `buildId`.
// Rooms pin it, and a client whose hash differs is told to update — so it has
// to describe exactly the bytes we shipped, which is what this script already
// computes. See docs/multiplayer/plan.md.
//
// Three files are excluded from both the hash and PRECACHE:
//   - sw.js, because it contains the hash (chicken and egg)
//   - version.json, for the same reason
//   - _headers / _redirects, because Netlify consumes them as configuration
//     and does NOT serve them. A precached `./_headers` 404s, and one 404
//     fails the whole cache.addAll(), which silently breaks SW installation.
//
// Caveat: changes to sw.js *logic* alone (fetch handler, etc.) won't bump
// VERSION, since sw.js is excluded from the hash. Touch any other file in the
// app dir, or hand-edit VERSION, to force invalidation in that case.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

import { PROTO_VERSION } from '../packages/netplay/src/protocol.js';

const appDir = process.argv[2];
if (!appDir) {
	console.error('usage: prepare-sw.js <appDir>');
	process.exit(1);
}

try {
	if (!statSync(appDir).isDirectory()) throw new Error('not a directory');
} catch {
	console.error(`prepare-sw: ${appDir} is not a directory`);
	process.exit(1);
}

const swPath = join(appDir, 'sw.js');
const swSrc = readFileSync(swPath, 'utf8');
if (!/const VERSION = '[^']+';/.test(swSrc)) {
	console.error(`prepare-sw: no VERSION constant found in ${swPath}`);
	process.exit(1);
}
if (!/const PRECACHE = \[[\s\S]*?\];/.test(swSrc)) {
	console.error(`prepare-sw: no PRECACHE array found in ${swPath}`);
	process.exit(1);
}

function walk(dir) {
	/** @type {string[]} */
	const out = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name.startsWith('.')) continue;
		const p = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...walk(p));
		else out.push(p);
	}
	return out;
}

/** Files that ship (or don't) but must not be hashed or precached. */
const EXCLUDED = new Set(['sw.js', 'version.json', '_headers', '_redirects']);

const files = walk(appDir)
	.filter((f) => !EXCLUDED.has(relative(appDir, f)))
	.sort();

// PRECACHE always includes the navigation URL ('./') so offline visits to the
// site root resolve from cache.
const precacheEntries = ['./', ...files.map((f) => './' + relative(appDir, f))];
const precacheLines = precacheEntries.map((e) => `\t'${e}',`).join('\n');
const precacheBlock = `const PRECACHE = [\n${precacheLines}\n];`;

let updated = swSrc.replace(/const PRECACHE = \[[\s\S]*?\];/, precacheBlock);

// Hash after PRECACHE rewrite so the hash reflects exactly what we're about to
// ship — but exclude sw.js from the hash itself (chicken-and-egg).
const hash = createHash('sha256');
for (const f of files) {
	hash.update(relative(appDir, f) + '\0');
	hash.update(readFileSync(f));
	hash.update('\0');
}
const version = hash.digest('hex').slice(0, 10);

updated = updated.replace(/const VERSION = '[^']+';/, `const VERSION = '${version}';`);

if (updated === swSrc) {
	console.log(`prepare-sw: ${appDir} VERSION already ${version} — no change`);
} else {
	writeFileSync(swPath, updated);
	console.log(`prepare-sw: ${appDir} VERSION → ${version} (don't forget to commit ${swPath})`);
}

// version.json is written after hashing, and is excluded from the hash — the
// multiplayer client reads it at boot to learn which build it is.
const gameId = basename(appDir);
writeFileSync(
	join(appDir, 'version.json'),
	`${JSON.stringify({ gameId, buildId: version, protocolVersion: PROTO_VERSION }, null, '\t')}\n`,
);
console.log(`prepare-sw: ${appDir} version.json → ${version}`);
