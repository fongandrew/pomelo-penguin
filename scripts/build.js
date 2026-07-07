#!/usr/bin/env node
// Mirrors public/<app> into dist/<app>, minifying HTML/JS/CSS along the way.
// Other file types (PNG, woff2, manifest, txt, etc.) are copied verbatim;
// PNGs are already optimized in source via `npm run optimize:images`.
// sw.js is copied verbatim too — minifying would break the regex match in
// prepare-sw.js, and the SW is small. After mirroring, prepare-sw.js runs
// against dist/ so VERSION and PRECACHE reflect the bytes we'll actually ship.

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = process.argv[2];
if (!app) {
	console.error('usage: build.js <appName>');
	process.exit(1);
}

const src = `public/${app}`;
const dst = `dist/${app}`;

if (!existsSync(src) || !statSync(src).isDirectory()) {
	console.error(`build: ${src} is not a directory`);
	process.exit(1);
}

if (existsSync(dst)) rmSync(dst, { recursive: true });
mkdirSync(dst, { recursive: true });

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

const HTML_MIN = 'node_modules/.bin/html-minifier-terser';
const ESBUILD = 'node_modules/.bin/esbuild';

for (const file of walk(src)) {
	const rel = relative(src, file);
	const out = join(dst, rel);
	mkdirSync(dirname(out), { recursive: true });

	const ext = extname(file).toLowerCase();
	// sw.js must stay verbatim (prepare-sw.js regex-edits it); vendored
	// third-party files are already minified, and esbuild's re-minify can
	// break their UMD wrappers (top-level `this` → undefined).
	if (rel === 'sw.js' || rel.startsWith('vendor/') || rel.includes('/vendor/')) {
		copyFileSync(file, out);
	} else if (ext === '.html') {
		execFileSync(
			HTML_MIN,
			[
				'--collapse-whitespace',
				'--remove-comments',
				'--minify-css',
				'true',
				'--minify-js',
				'true',
				'-o',
				out,
				file,
			],
			{ stdio: 'inherit' },
		);
	} else if (ext === '.js') {
		execFileSync(
			ESBUILD,
			['--minify', '--target=es2020', '--log-level=warning', `--outfile=${out}`, file],
			{ stdio: 'inherit' },
		);
	} else if (ext === '.css') {
		execFileSync(ESBUILD, ['--minify', '--log-level=warning', `--outfile=${out}`, file], {
			stdio: 'inherit',
		});
	} else {
		copyFileSync(file, out);
	}
}

const here = dirname(fileURLToPath(import.meta.url));
if (existsSync(join(dst, 'sw.js'))) {
	execFileSync('node', [join(here, 'prepare-sw.js'), dst], { stdio: 'inherit' });
}

console.log(`build: ${app} → ${dst}`);
