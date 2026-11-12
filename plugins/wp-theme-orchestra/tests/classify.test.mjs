import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
	clusterNumbers,
	classifyColors,
	typeScale,
	spacingScale,
	radiusScale,
	shadows,
	layoutInfo,
} from '../skills/wp-theme-orchestra/scripts/lib/classify.mjs';

/** Minimal stand-in for a census element. */
function el(overrides = {}) {
	return {
		tag: 'div',
		role: null,
		cls: '',
		text: 'some text',
		rect: { x: 0, y: 0, w: 100, h: 100 },
		area: 10_000,
		style: {
			backgroundColor: 'rgba(0, 0, 0, 0)',
			color: 'rgb(17, 24, 39)',
			fontSize: '16px',
			fontWeight: '400',
			lineHeight: '24px',
			letterSpacing: 'normal',
			fontFamily: 'Inter, sans-serif',
			borderTopLeftRadius: '0px',
			boxShadow: 'none',
			paddingTop: '0px',
			paddingBottom: '0px',
			marginTop: '0px',
			marginBottom: '0px',
			gap: 'normal',
			rowGap: 'normal',
		},
		headings: false,
		isButton: false,
		isLink: false,
		isInput: false,
		isNav: false,
		isPara: false,
		...overrides,
	};
}

test('clusterNumbers groups values within tolerance and averages them', () => {
	const result = clusterNumbers([16, 16.4, 17, 32, 33], 1);

	assert.equal(result.length, 2);
	assert.equal(result[0].count, 3);
	assert.ok(Math.abs(result[0].value - 16.47) < 0.01);
	assert.equal(result[1].count, 2);
});

test('clusterNumbers ignores non-finite and non-positive values', () => {
	assert.deepEqual(clusterNumbers([0, NaN, -4, Infinity], 1), []);
});

test('classifyColors assigns canvas to the body background', () => {
	const colours = classifyColors([el({ tag: 'body', style: { ...el().style, backgroundColor: 'rgb(255, 255, 255)' } })]);

	assert.equal(colours[0].hex, '#ffffff');
	assert.equal(colours[0].role, 'canvas');
});

test('classifyColors assigns body-text to paragraph foreground', () => {
	const colours = classifyColors([el({ tag: 'p', isPara: true, style: { ...el().style, color: 'rgb(17, 24, 39)' } })]);

	assert.equal(colours[0].role, 'body-text');
	assert.equal(colours[0].hex, '#111827');
});

test('classifyColors assigns primary to a button background', () => {
	const colours = classifyColors([
		el({ tag: 'button', isButton: true, style: { ...el().style, backgroundColor: 'rgb(13, 102, 204)' } }),
	]);

	assert.equal(colours[0].role, 'primary');
});

test('classifyColors upgrades a generic text role to a semantic one', () => {
	const colours = classifyColors([
		el({ tag: 'body', style: { ...el().style, color: 'rgb(17, 24, 39)' } }),
		el({ tag: 'p', isPara: true, style: { ...el().style, color: 'rgb(17, 24, 39)' } }),
	]);

	assert.equal(colours.length, 1);
	assert.equal(colours[0].role, 'body-text');
});

test('classifyColors counts repeats of the same colour', () => {
	const colours = classifyColors([el({ tag: 'p', isPara: true }), el({ tag: 'p', isPara: true })]);

	assert.equal(colours.length, 1);
	assert.equal(colours[0].usage, 2);
});

test('typeScale picks body by rendered area, not by element count', () => {
	const elements = [
		...Array.from({ length: 5 }, () => el({ tag: 'p', isPara: true, area: 1000, style: { ...el().style, fontSize: '16px' } })),
		el({ tag: 'h1', headings: true, area: 4000, style: { ...el().style, fontSize: '48px', fontWeight: '700', lineHeight: '58px' } }),
	];

	const { scale } = typeScale(elements);
	const body = scale.find((s) => s.slug === 'body');

	assert.equal(body.px, 16);
	assert.ok(scale.some((s) => s.slug === 'h1' && s.px === 48));
});

test('typeScale picks a non-heading size for body even when a heading dominates the page', () => {
	const elements = [
		el({ tag: 'h1', headings: true, area: 50_000, style: { ...el().style, fontSize: '48px' } }),
		el({ tag: 'p', isPara: true, area: 5_000, style: { ...el().style, fontSize: '16px' } }),
	];

	const { scale } = typeScale(elements);

	assert.equal(scale.find((s) => s.slug === 'body').px, 16);
	assert.equal(scale.find((s) => s.slug === 'h1').px, 48);
});

test('typeScale names headings by their real tag, not by size order', () => {
	// A magazine layout can have an oversized h2 ("Get started") above a
	// smaller h1. Naming by descending size would swap them.
	const elements = [
		el({ tag: 'h1', headings: true, area: 8_000, style: { ...el().style, fontSize: '70px' } }),
		el({ tag: 'h2', headings: true, area: 30_000, style: { ...el().style, fontSize: '120px' } }),
		el({ tag: 'p', isPara: true, area: 50_000, style: { ...el().style, fontSize: '16px' } }),
	];

	const { scale } = typeScale(elements);

	assert.equal(scale.find((s) => s.slug === 'h1').px, 70);
	assert.equal(scale.find((s) => s.slug === 'h2').px, 120);
});

test('typeScale never emits a duplicate slug', () => {
	const elements = [
		el({ tag: 'h2', headings: true, area: 9_000, style: { ...el().style, fontSize: '32px' } }),
		el({ tag: 'h2', headings: true, area: 4_000, style: { ...el().style, fontSize: '24px' } }),
		el({ tag: 'p', isPara: true, area: 50_000, style: { ...el().style, fontSize: '16px' } }),
	];

	const { scale } = typeScale(elements);
	const slugs = scale.map((s) => s.slug);

	assert.equal(new Set(slugs).size, slugs.length, `duplicate slug in ${slugs.join(', ')}`);
});

test('typeScale derives a unitless line-height ratio', () => {
	const { scale } = typeScale([el({ tag: 'p', isPara: true, style: { ...el().style, fontSize: '20px', lineHeight: '30px' } })]);

	assert.equal(scale.find((s) => s.slug === 'body').lineHeight, 1.5);
});

test('spacingScale detects an 8px base', () => {
	const elements = [];
	for (const v of ['8px', '16px', '24px', '32px', '8px', '16px', '24px', '32px']) {
		elements.push(el({ style: { ...el().style, paddingTop: v } }));
	}

	const { base, scale } = spacingScale(elements);

	assert.equal(base, 8);
	assert.deepEqual(scale.map((s) => s.px), [8, 16, 24, 32]);
});

test('spacingScale ignores one-off values', () => {
	const elements = [
		el({ style: { ...el().style, paddingTop: '16px' } }),
		el({ style: { ...el().style, paddingTop: '16px' } }),
		el({ style: { ...el().style, paddingTop: '16px' } }),
		el({ style: { ...el().style, paddingTop: '13px' } }),
	];

	const { scale } = spacingScale(elements);

	assert.deepEqual(scale.map((s) => s.px), [16]);
});

test('radiusScale collects distinct radii and marks pill values as full', () => {
	const elements = [
		el({ style: { ...el().style, borderTopLeftRadius: '4px' } }),
		el({ style: { ...el().style, borderTopLeftRadius: '4px' } }),
		el({ style: { ...el().style, borderTopLeftRadius: '9999px' } }),
		el({ style: { ...el().style, borderTopLeftRadius: '9999px' } }),
	];

	const scale = radiusScale(elements);

	assert.equal(scale.sm.px, 4);
	assert.equal(scale.full.px, 9999);
});

test('shadows ranks distinct box-shadows by usage', () => {
	const shadow = '0 1px 2px rgba(0,0,0,.08)';
	const elements = [
		el({ style: { ...el().style, boxShadow: shadow } }),
		el({ style: { ...el().style, boxShadow: shadow } }),
		el({ style: { ...el().style, boxShadow: 'none' } }),
	];

	const result = shadows(elements);

	assert.equal(result.length, 1);
	assert.equal(result[0].value, shadow);
	assert.equal(result[0].usage, 2);
});

test('layoutInfo picks the content width governing the most page area', () => {
	const containers = [
		{ width: 720, area: 400_000, maxWidth: '720px', centered: true },
		{ width: 1200, area: 100_000, maxWidth: '1200px', centered: true },
	];

	const { contentSize, wideSize } = layoutInfo(containers, []);

	assert.equal(contentSize, 720);
	assert.equal(wideSize, 1200);
});

test('layoutInfo converts em media queries to pixel breakpoints', () => {
	const { breakpoints } = layoutInfo([], ['(min-width: 48em)', '(max-width: 600px)']);

	assert.deepEqual(breakpoints, [600, 768]);
});
