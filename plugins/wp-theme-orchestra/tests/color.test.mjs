import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
	normaliseColor,
	contrastRatio,
	wcagLevel,
} from '../skills/wp-theme-orchestra/scripts/lib/color.mjs';

test('normaliseColor converts modern rgb() syntax to lowercase hex', () => {
	assert.equal(normaliseColor('rgb(13, 102, 204)'), '#0d66cc');
});

test('normaliseColor expands 3-digit hex', () => {
	assert.equal(normaliseColor('#FFF'), '#ffffff');
});

test('normaliseColor passes through 6-digit hex lowercased', () => {
	assert.equal(normaliseColor('#0D66CC'), '#0d66cc');
});

test('normaliseColor drops the alpha channel of an opaque rgba()', () => {
	assert.equal(normaliseColor('rgba(17, 24, 39, 1)'), '#111827');
});

test('normaliseColor returns null for fully transparent colours', () => {
	assert.equal(normaliseColor('rgba(0, 0, 0, 0)'), null);
	assert.equal(normaliseColor('rgb(0 0 0 / 0)'), null);
	assert.equal(normaliseColor('transparent'), null);
});

test('normaliseColor returns null for empty and none', () => {
	assert.equal(normaliseColor(''), null);
	assert.equal(normaliseColor('none'), null);
	assert.equal(normaliseColor(undefined), null);
});

test('contrastRatio of black on white is 21', () => {
	assert.equal(contrastRatio('#000000', '#ffffff'), 21);
});

test('contrastRatio of a colour against itself is 1', () => {
	assert.equal(contrastRatio('#336699', '#336699'), 1);
});

test('contrastRatio is order independent', () => {
	assert.equal(contrastRatio('#000000', '#ffffff'), contrastRatio('#ffffff', '#000000'));
});

test('wcagLevel classifies by ratio', () => {
	assert.equal(wcagLevel(21), 'AAA');
	assert.equal(wcagLevel(7), 'AAA');
	assert.equal(wcagLevel(4.5), 'AA');
	assert.equal(wcagLevel(4.49), 'AA-large');
	assert.equal(wcagLevel(3), 'AA-large');
	assert.equal(wcagLevel(2.99), 'FAIL');
});
