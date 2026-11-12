import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
	stylesheetsFromHar,
	fontFacesFromCss,
	rootCustomPropsFromCss,
	mergeHarInto,
} from '../skills/wp-theme-orchestra/scripts/lib/har.mjs';

const CSS = `
@font-face{font-family:'EB Garamond';src:url(https://cdn.example.com/ebgaramond.woff2) format('woff2');font-weight:400;font-style:normal;font-display:swap}
@font-face{font-family:Inter;src:url(https://cdn.example.com/inter.woff2) format('woff2');font-weight:100 900;font-display:swap}
:root{--wp--style--global--content-size:680px;--brand:#0d66cc}
html{--space-4:1rem}
`;

function har(entries) {
	return { log: { version: '1.2', entries } };
}

function entry(url, mimeType, text) {
	return { request: { url }, response: { content: { mimeType, text, encoding: 'base64-or-plain' } } };
}

test('stylesheetsFromHar keeps only CSS responses', () => {
	const doc = har([
		entry('https://cdn.example.com/app.css', 'text/css; charset=utf-8', CSS),
		entry('https://cdn.example.com/app.js', 'application/javascript', 'console.log(1)'),
		entry('https://cdn.example.com/f.woff2', 'font/woff2', 'binary'),
	]);

	const sheets = stylesheetsFromHar(doc);

	assert.equal(sheets.length, 1);
	assert.equal(sheets[0].url, 'https://cdn.example.com/app.css');
	assert.match(sheets[0].css, /@font-face/);
});

test('stylesheetsFromHar tolerates a malformed or empty HAR', () => {
	assert.deepEqual(stylesheetsFromHar(null), []);
	assert.deepEqual(stylesheetsFromHar({}), []);
	assert.deepEqual(stylesheetsFromHar({ log: {} }), []);
});

test('stylesheetsFromHar decodes base64 bodies', () => {
	const encoded = Buffer.from(CSS, 'utf8').toString('base64');
	const doc = har([
		{
			request: { url: 'https://cdn.example.com/app.css' },
			response: { content: { mimeType: 'text/css', text: encoded, encoding: 'base64' } },
		},
	]);

	assert.match(stylesheetsFromHar(doc)[0].css, /EB Garamond/);
});

test('fontFacesFromCss reads family, src and weight', () => {
	const faces = fontFacesFromCss(CSS);

	assert.equal(faces.length, 2);
	assert.equal(faces[0].family, 'EB Garamond');
	assert.match(faces[0].src, /ebgaramond\.woff2/);
	assert.equal(faces[0].weight, '400');
	assert.equal(faces[1].family, 'Inter');
	assert.equal(faces[1].weight, '100 900');
});

test('mergeHarInto adds faces the page CSSOM could not see', () => {
	const census = { fontFaces: [], customProps: {} };
	const merged = mergeHarInto(census, har([entry('https://cdn.example.com/app.css', 'text/css', CSS)]));

	assert.equal(merged.fontFaces.length, 2);
	assert.equal(merged.customProps['--brand'], '#0d66cc');
});

test('mergeHarInto does not duplicate a face the page already reported', () => {
	const census = {
		fontFaces: [{ family: 'Inter', weight: '400', style: 'normal', src: 'url(inter.woff2)' }],
		customProps: {},
	};

	const merged = mergeHarInto(census, har([entry('https://cdn.example.com/app.css', 'text/css', CSS)]));

	assert.equal(merged.fontFaces.filter((f) => f.family === 'Inter').length, 1);
	assert.equal(merged.fontFaces.length, 2, 'EB Garamond should still be added');
});

test('mergeHarInto never overwrites a value the page itself reported', () => {
	const census = { fontFaces: [], customProps: { '--wp--style--global--content-size': '999px' } };

	const merged = mergeHarInto(census, har([entry('https://cdn.example.com/app.css', 'text/css', CSS)]));

	assert.equal(merged.customProps['--wp--style--global--content-size'], '999px');
});

test('fontFacesFromCss returns nothing for css with no font faces', () => {
	assert.deepEqual(fontFacesFromCss(':root{--a:1}'), []);
});

test('rootCustomPropsFromCss reads :root and html blocks only', () => {
	const props = rootCustomPropsFromCss(CSS);

	assert.equal(props['--wp--style--global--content-size'], '680px');
	assert.equal(props['--brand'], '#0d66cc');
	assert.equal(props['--space-4'], '1rem');
});

test('rootCustomPropsFromCss ignores component-scoped declarations', () => {
	const props = rootCustomPropsFromCss('.card{--radius:8px}');

	assert.deepEqual(props, {});
});
