import { test } from 'node:test';
import assert from 'node:assert/strict';

import { compareScores } from '../skills/wp-theme-orchestra/scripts/lib/coverage.mjs';

function score(overrides = {}) {
	return {
		color: {
			canvas: { hex: '#ffffff' },
			heading: { hex: '#1e1e1e' },
			brand: { hex: '#3858e9' },
		},
		typography: { scale: [{ slug: 'body', px: 16 }, { slug: 'h1', px: 70 }] },
		spacing: { base: 10, scale: [{ slug: 'md', px: 20 }] },
		layout: { contentSize: 680, wideSize: 1160 },
		...overrides,
	};
}

test('identical scores compare clean', () => {
	const result = compareScores(score(), score());

	assert.equal(result.ok, true);
	assert.equal(result.colourCoverage, 1);
	assert.equal(result.typeCoverage, 1);
	assert.deepEqual(result.missingColours, []);
});

test('slugs that differ but values that match are not a mismatch', () => {
	const built = score({
		color: { base: { hex: '#ffffff' }, ink: { hex: '#1e1e1e' }, accent: { hex: '#3858e9' } },
		typography: { scale: [{ slug: 'text', px: 16 }, { slug: 'display', px: 70 }] },
	});

	const result = compareScores(score(), built);

	assert.equal(result.colourCoverage, 1);
	assert.equal(result.typeCoverage, 1);
	assert.equal(result.ok, true);
});

test('a colour absent from the built theme is reported but does not fail the build', () => {
	// A theme may drop a colour deliberately — for contrast, or to keep the
	// palette small. Coverage is a judgement call; the structure is the gate.
	const built = score({ color: { canvas: { hex: '#ffffff' }, heading: { hex: '#1e1e1e' } } });

	const result = compareScores(score(), built);

	assert.equal(result.missingColours.length, 1);
	assert.equal(result.missingColours[0], '#3858e9');
	assert.equal(result.colourCoverage, 0.67);
	assert.equal(result.ok, true, 'structure still matches, so the build is not failed');
});

test('shorthand hex is the same colour', () => {
	const built = score({ color: { a: { hex: '#fff' }, b: { hex: '#1e1e1e' }, c: { hex: '#3858e9' } } });

	assert.equal(compareScores(score(), built).colourCoverage, 1);
});

test('duplicate colours are counted once', () => {
	const reference = score({ color: { a: { hex: '#111111' }, b: { hex: '#222222' }, c: { hex: '#222222' } } });
	const built = score({ color: { a: { hex: '#111111' } } });

	const result = compareScores(reference, built);

	assert.equal(result.colourCoverage, 0.5);
	assert.deepEqual(result.missingColours, ['#222222']);
});

test('a non-numeric type size is reported rather than silently dropped', () => {
	const reference = score({ typography: { scale: [{ slug: 'body', px: '16' }] } });
	const built = score({ typography: { scale: [{ slug: 'body', px: 16 }] } });

	const result = compareScores(reference, built);

	assert.equal(result.typeCoverage, 0);
	assert.deepEqual(result.missingSizes, ['16']);
});

test('two empty scores do not pass', () => {
	assert.equal(compareScores({}, {}).ok, false);
	assert.equal(compareScores(null, null).ok, false);
});

test('a type size within tolerance counts as covered', () => {
	const built = score({ typography: { scale: [{ slug: 'a', px: 17 }, { slug: 'b', px: 72 }] } });

	const result = compareScores(score(), built);

	assert.equal(result.typeCoverage, 1);
});

test('a type size outside tolerance is reported', () => {
	const built = score({ typography: { scale: [{ slug: 'a', px: 16 }, { slug: 'b', px: 40 }] } });

	const result = compareScores(score(), built);

	assert.deepEqual(result.missingSizes, [70]);
});

test('layout mismatch is reported separately from palette', () => {
	const built = score({ layout: { contentSize: 720, wideSize: 1200 } });

	const result = compareScores(score(), built);

	assert.equal(result.layout.contentSize.reference, 680);
	assert.equal(result.layout.contentSize.built, 720);
	assert.equal(result.layout.contentSize.match, false);
	assert.equal(result.layout.wideSize.match, false);
	assert.equal(result.colourCoverage, 1);
});

test('spacing base mismatch is reported', () => {
	const built = score({ spacing: { base: 8, scale: [] } });

	assert.equal(compareScores(score(), built).spacingBase.match, false);
});

test('an empty built theme does not divide by zero', () => {
	const result = compareScores(score(), {});

	assert.equal(result.colourCoverage, 0);
	assert.equal(result.typeCoverage, 0);
	assert.equal(result.ok, false);
});
