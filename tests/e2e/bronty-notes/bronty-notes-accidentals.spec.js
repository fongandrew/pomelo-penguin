import { expect, test } from '@playwright/test';

/**
 * Smoke for the sharps & flats levels: per-note accidentals carry their spelling,
 * key-signature levels expose the signature + cancelling naturals, and a full
 * accidental song is playable end-to-end in turn mode. State only, never pixels.
 */

test('per-note accidental level carries spellings and no key signature', async ({ page }) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	const info = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.pause();
		g.debug.start(13); // Für Elise — D♯ / G♯ as per-note sharps
		return {
			key: g.state.key,
			keyMarks: g.state.keyMarks.length,
			dSharp: g.state.leaves.find((/** @type {any} */ l) => l.name === 'D#5'),
		};
	});
	expect(info.key).toBe('');
	expect(info.keyMarks).toBe(0);
	expect(info.dSharp.acc).toBe('#');
	expect(info.dSharp.letter).toBe('D');
});

test('key-signature level exposes the signature and a cancelling natural', async ({ page }) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');

	const info = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.pause();
		g.debug.start(21); // Greensleeves in D minor — one flat (B♭)
		return {
			key: g.state.key,
			keyLetters: g.state.keyLetters,
			keyMarks: g.state.keyMarks.map((/** @type {any} */ m) => ({
				letter: m.letter,
				acc: m.acc,
			})),
			// A B♮ (Dorian sixth) cancels the key's B♭ → drawn with a natural.
			natural: g.state.leaves.find(
				(/** @type {any} */ l) => l.letter === 'B' && l.acc === '',
			),
			// The raised leading tone is a per-note sharp.
			cSharp: g.state.leaves.find((/** @type {any} */ l) => l.name === 'C#5'),
		};
	});
	expect(info.key).toBe('Dm');
	expect(info.keyLetters).toEqual({ B: 'b' });
	expect(info.keyMarks).toEqual([{ letter: 'B', acc: 'b' }]);
	expect(info.natural).toBeTruthy();
	expect(info.cSharp.acc).toBe('#');
});

test('a sharps & flats song plays to the results screen in turn mode', async ({ page }) => {
	await page.goto('/bronty-notes/');
	await page.waitForFunction(() => typeof (/** @type {any} */ (window).__game) !== 'undefined');
	await page.evaluate(() => localStorage.clear());

	const result = await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.pause();
		g.debug.start(16); // Joy to the World in D — F♯ and C♯ from the key signature
		for (const leaf of g.state.leaves.slice()) g.debug.press(leaf.midi);
		return { score: g.debug.score(), index: g.debug.currentIndex() };
	});
	expect(result.score).toBe(result.index);
	expect(result.score).toBeGreaterThan(0);

	await page.evaluate(() => {
		const g = /** @type {any} */ (window).__game;
		g.debug.tick(0.016);
		g.debug.tick(1);
	});
	expect(await page.evaluate(() => /** @type {any} */ (window).__game.debug.phase())).toBe(2);
});
