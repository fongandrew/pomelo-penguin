// @vitest-environment node
/**
 * prepare-sw.js stamps the build hash that multiplayer rooms pin on, so its
 * exclusion rules are load-bearing in two directions at once: get them wrong
 * and either the hash never changes, or the service worker silently stops
 * installing.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SW_TEMPLATE = `const VERSION = 'dev';
const PRECACHE = [
	'./',
];
`;

/** @type {string} */
let dir;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'prepare-sw-'));
	mkdirSync(join(dir, 'src'), { recursive: true });
	writeFileSync(join(dir, 'sw.js'), SW_TEMPLATE);
	writeFileSync(join(dir, 'index.html'), '<!doctype html>');
	writeFileSync(join(dir, 'src', 'main.js'), 'export const a = 1;\n');
	writeFileSync(join(dir, '_headers'), '/index.html\n  Cache-Control: no-store\n');
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

function run() {
	execFileSync('node', ['scripts/prepare-sw.js', dir], { stdio: 'pipe' });
	return {
		sw: readFileSync(join(dir, 'sw.js'), 'utf8'),
		version: JSON.parse(readFileSync(join(dir, 'version.json'), 'utf8')),
	};
}

describe('prepare-sw', () => {
	it('precaches real assets', () => {
		const { sw } = run();
		expect(sw).toContain("'./index.html',");
		expect(sw).toContain("'./src/main.js',");
		expect(sw).toContain("'./',");
	});

	it('never precaches _headers', () => {
		// Netlify consumes _headers as configuration and does not serve it. A
		// precached './_headers' 404s, and one 404 rejects the whole
		// cache.addAll() — the service worker then silently never installs.
		const { sw } = run();
		expect(sw).not.toContain('_headers');
	});

	it('never precaches sw.js or version.json', () => {
		const { sw } = run();
		expect(sw).not.toContain("'./sw.js'");
		expect(sw).not.toContain("'./version.json'");
	});

	it('writes version.json with the same hash it stamps into the worker', () => {
		const { sw, version } = run();
		const stamped = /const VERSION = '([^']+)';/.exec(sw)?.[1];
		expect(stamped).toMatch(/^[0-9a-f]{10}$/);
		expect(version.buildId).toBe(stamped);
		expect(version.protocolVersion).toBe(1);
	});

	it('is idempotent — a second run does not move the hash', () => {
		const first = run();
		const second = run();
		expect(second.version.buildId).toBe(first.version.buildId);
	});

	it('changes the hash when an asset changes', () => {
		const before = run().version.buildId;
		writeFileSync(join(dir, 'src', 'main.js'), 'export const a = 2;\n');
		expect(run().version.buildId).not.toBe(before);
	});

	it('does not change the hash when only _headers changes', () => {
		// _headers is excluded from the hash because it is excluded from the
		// bundle; a caching-policy edit should not invalidate every client's cache.
		const before = run().version.buildId;
		writeFileSync(join(dir, '_headers'), '/index.html\n  Cache-Control: max-age=0\n');
		expect(run().version.buildId).toBe(before);
	});
});
