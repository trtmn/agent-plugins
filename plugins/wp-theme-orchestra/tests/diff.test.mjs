import { test } from 'node:test';
import assert from 'node:assert/strict';

import { diffTokens } from '../skills/wp-theme-orchestra/scripts/lib/diff.mjs';

function score(overrides = {}) {
	return {
		color: { brand: { hex: '#0d66cc' }, canvas: { hex: '#ffffff' } },
		typography: { scale: [{ slug: 'body', px: 16 }, { slug: 'h1', px: 48 }] },
		spacing: { scale: [{ slug: 'md', px: 16 }] },
		...overrides,
	};
}

test('diffTokens reports nothing when the built theme matches the score', () => {
	assert.deepEqual(diffTokens(score(), score()), []);
});

test('diffTokens reports a colour that drifted', () => {
	const drifts = diffTokens(score(), score({ color: { brand: { hex: '#0b5bb5' }, canvas: { hex: '#ffffff' } } }));

	assert.equal(drifts.length, 1);
	assert.equal(drifts[0].type, 'color');
	assert.equal(drifts[0].slug, 'brand');
	assert.equal(drifts[0].reference, '#0d66cc');
	assert.equal(drifts[0].built, '#0b5bb5');
});

test('diffTokens treats a colour case difference as a match', () => {
	const drifts = diffTokens(score(), score({ color: { brand: { hex: '#0D66CC' }, canvas: { hex: '#ffffff' } } }));

	assert.deepEqual(drifts, []);
});

test('diffTokens allows a type size within tolerance', () => {
	const drifts = diffTokens(score(), score({ typography: { scale: [{ slug: 'body', px: 17 }, { slug: 'h1', px: 48 }] } }));

	assert.deepEqual(drifts, []);
});

test('diffTokens reports a type size beyond tolerance', () => {
	const drifts = diffTokens(score(), score({ typography: { scale: [{ slug: 'body', px: 20 }, { slug: 'h1', px: 48 }] } }));

	assert.equal(drifts.length, 1);
	assert.equal(drifts[0].type, 'fontSize');
	assert.equal(drifts[0].slug, 'body');
});

test('diffTokens reports a spacing step that drifted', () => {
	const drifts = diffTokens(score(), score({ spacing: { scale: [{ slug: 'md', px: 24 }] } }));

	assert.equal(drifts.length, 1);
	assert.equal(drifts[0].type, 'spacing');
});

test('diffTokens reports a slug missing from the built theme', () => {
	const drifts = diffTokens(score(), score({ color: { canvas: { hex: '#ffffff' } } }));

	assert.equal(drifts.length, 1);
	assert.equal(drifts[0].status, 'missing');
	assert.equal(drifts[0].slug, 'brand');
});
