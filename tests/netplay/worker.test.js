// @vitest-environment node
/**
 * The origin gate both adapters share. The Durable Object itself is exercised
 * against the real runtime by `npm run test:do` (scripts/smoke-do.js) — workerd
 * takes too long to boot to belong in the default unit suite.
 */

import { describe, expect, it } from 'vitest';

import { originAllowed } from '../../packages/netplay/src/origin.js';

const ALLOWED = 'https://*.pomelopenguin.com,http://localhost:3000';

describe('originAllowed', () => {
	it('accepts an exact match', () => {
		expect(originAllowed('http://localhost:3000', ALLOWED)).toBe(true);
	});

	it('accepts any subdomain covered by the wildcard', () => {
		expect(originAllowed('https://duck-boat.pomelopenguin.com', ALLOWED)).toBe(true);
		expect(originAllowed('https://net-lab.pomelopenguin.com', ALLOWED)).toBe(true);
	});

	it('rejects a stranger', () => {
		expect(originAllowed('https://evil.example.com', ALLOWED)).toBe(false);
	});

	it('rejects a lookalike that merely contains the domain', () => {
		// The check is a real prefix/suffix match, not a substring search — this is
		// the case that makes a naive `includes` implementation wrong.
		expect(originAllowed('https://pomelopenguin.com.evil.example', ALLOWED)).toBe(false);
		expect(originAllowed('https://evil.example/pomelopenguin.com', ALLOWED)).toBe(false);
	});

	it('rejects a missing origin when a list is configured', () => {
		// WebSocket upgrades are not CORS-gated, so a request with no Origin is
		// exactly what a non-browser client sends.
		expect(originAllowed(null, ALLOWED)).toBe(false);
	});

	it('allows everything when unconfigured, for local dev', () => {
		expect(originAllowed(null, '')).toBe(true);
		expect(originAllowed('https://anything', '')).toBe(true);
	});

	it('honours a bare wildcard', () => {
		expect(originAllowed('https://anything', '*')).toBe(true);
	});

	it('ignores whitespace and empty entries in the list', () => {
		expect(originAllowed('https://a.example', ' https://a.example , ,')).toBe(true);
	});

	it('does not let the wildcard swallow the scheme', () => {
		expect(originAllowed('http://duck-boat.pomelopenguin.com', ALLOWED)).toBe(false);
	});
});
