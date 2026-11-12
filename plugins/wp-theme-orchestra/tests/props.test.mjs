import { test } from 'node:test';
import assert from 'node:assert/strict';

import { PROPERTY_MAP, ELEMENT_SELECTOR } from '../skills/wp-theme-orchestra/scripts/lib/props.mjs';

test('every CSS property name is kebab-case', () => {
	for (const [, cssProperty] of PROPERTY_MAP) {
		assert.match(cssProperty, /^[a-z]+(-[a-z]+)*$/, `"${cssProperty}" must be kebab-case for getPropertyValue()`);
	}
});

test('every map key is camelCase and non-empty', () => {
	for (const [key] of PROPERTY_MAP) {
		assert.match(key, /^[a-z][A-Za-z0-9]*$/, `"${key}" must be a camelCase key`);
	}
});

test('the map covers the properties the token extractor depends on', () => {
	const values = new Set(PROPERTY_MAP.map(([, cssProperty]) => cssProperty));

	for (const required of [
		'font-size',
		'font-family',
		'font-weight',
		'line-height',
		'color',
		'background-color',
		'border-top-left-radius',
		'box-shadow',
		'padding-top',
		'gap',
		'max-width',
	]) {
		assert.ok(values.has(required), `missing "${required}"`);
	}
});

test('the map has no duplicate property names', () => {
	const values = PROPERTY_MAP.map(([, cssProperty]) => cssProperty);
	assert.equal(new Set(values).size, values.length);
});

test('the element selector includes html and body so the canvas colour is measured', () => {
	assert.match(ELEMENT_SELECTOR, /\bhtml\b/);
	assert.match(ELEMENT_SELECTOR, /\bbody\b/);
});
