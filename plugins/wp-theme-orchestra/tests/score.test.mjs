import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildScore } from '../skills/wp-theme-orchestra/scripts/lib/score.mjs';

function census(overrides = {}) {
	return {
		url: 'https://example.com/',
		title: 'Example',
		viewport: { w: 1440, h: 900, dpr: 1 },
		rootFontSize: 16,
		elements: [
			{
				tag: 'body',
				text: 'Example',
				area: 1_000_000,
				headings: false,
				isButton: false,
				isLink: false,
				isNav: false,
				isPara: false,
				style: {
					backgroundColor: 'rgb(255, 255, 255)',
					color: 'rgb(17, 24, 39)',
					fontSize: '16px',
					fontWeight: '400',
					lineHeight: '24px',
					letterSpacing: 'normal',
					borderTopLeftRadius: '0px',
					boxShadow: 'none',
					paddingTop: '0px',
				},
			},
			{
				tag: 'p',
				text: 'Body copy that is long enough',
				area: 20_000,
				headings: false,
				isButton: false,
				isLink: false,
				isNav: false,
				isPara: true,
				style: {
					backgroundColor: 'rgba(0, 0, 0, 0)',
					color: 'rgb(17, 24, 39)',
					fontSize: '16px',
					fontWeight: '400',
					lineHeight: '24px',
					letterSpacing: 'normal',
					borderTopLeftRadius: '0px',
					boxShadow: 'none',
					paddingTop: '0px',
				},
			},
			{
				tag: 'h1',
				text: 'A headline',
				area: 8_000,
				headings: true,
				isButton: false,
				isLink: false,
				isNav: false,
				isPara: false,
				style: {
					backgroundColor: 'rgba(0, 0, 0, 0)',
					color: 'rgb(17, 24, 39)',
					fontSize: '48px',
					fontWeight: '700',
					lineHeight: '56px',
					letterSpacing: 'normal',
					borderTopLeftRadius: '0px',
					boxShadow: 'none',
					paddingTop: '32px',
				},
			},
		],
		customProps: { '--brand': '#0d66cc' },
		fontFaces: [{ family: 'Inter', weight: '400', style: 'normal', src: 'url(inter.woff2)' }],
		mediaQueries: ['(min-width: 48em)'],
		sections: [{ tag: 'section', y: 0, h: 600, background: 'rgb(255,255,255)', heading: 'A headline' }],
		containers: [{ width: 720, area: 500_000, maxWidth: '720px', centered: true }],
		stylesheetErrors: 0,
		...overrides,
	};
}

test('buildScore emits every token family', () => {
	const score = buildScore(census(), { url: 'https://example.com/' });

	for (const key of ['meta', 'color', 'typography', 'spacing', 'radius', 'shadow', 'layout', 'a11y']) {
		assert.ok(key in score, `missing ${key}`);
	}
});

test('buildScore records the source url and capture time', () => {
	const score = buildScore(census(), { url: 'https://example.com/' });

	assert.equal(score.meta.source.url, 'https://example.com/');
	assert.match(score.meta.source.capturedAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('buildScore gives each colour a unique slug even when roles repeat', () => {
	const twoParas = census();
	twoParas.elements.push({
		...twoParas.elements[1],
		style: { ...twoParas.elements[1].style, color: 'rgb(90, 90, 90)' },
	});

	const score = buildScore(twoParas, { url: 'https://example.com/' });
	const slugs = Object.keys(score.color);

	assert.equal(new Set(slugs).size, slugs.length);
});

test('buildScore computes a contrast pair with its wcag level', () => {
	const score = buildScore(census(), { url: 'https://example.com/' });

	assert.equal(score.a11y.contrastPairs.length, 1);
	assert.equal(score.a11y.contrastPairs[0].fg, '#111827');
	assert.equal(score.a11y.contrastPairs[0].bg, '#ffffff');
	assert.equal(score.a11y.contrastPairs[0].wcag, 'AAA');
});

test('buildScore prefers the page global layout custom properties', () => {
	const c = census();
	c.customProps = {
		'--wp--style--global--content-size': '680px',
		'--wp--style--global--wide-size': '1160px',
	};

	const score = buildScore(c, { url: 'https://example.com/' });

	assert.equal(score.layout.contentSize, 680);
	assert.equal(score.layout.wideSize, 1160);
});

test('buildScore ignores an unparseable layout custom property', () => {
	const c = census();
	c.customProps = { '--wp--style--global--content-size': 'var(--x)' };

	const score = buildScore(c, { url: 'https://example.com/' });

	assert.equal(score.layout.contentSize, 720);
});

test('buildScore prefers a declared spacing baseline over the inferred base', () => {
	const c = census();
	c.customProps = { '--wp--custom--margin--baseline': '10px' };

	const score = buildScore(c, { url: 'https://example.com/' });

	assert.equal(score.spacing.base, 10);
});

test('buildScore drops one-off colours when enough recurring ones exist', () => {
	const c = census();
	const template = c.elements[1];
	for (let i = 0; i < 6; i++) {
		for (let rep = 0; rep < 2; rep++) {
			c.elements.push({ ...template, style: { ...template.style, color: `rgb(${20 + i * 30}, 20, 20)` } });
		}
	}
	c.elements.push({ ...template, style: { ...template.style, color: 'rgb(1, 2, 3)' } });

	const score = buildScore(c, { url: 'https://example.com/' });

	assert.ok(!Object.values(score.color).some((entry) => entry.hex === '#010203'), 'one-off colour kept');
});

test('buildScore slugs font families uniquely', () => {
	const c = census();
	c.fontFaces = [{ family: 'Anton', weight: '400' }, { family: 'Inter', weight: '400' }, { family: 'EB Garamond', weight: '400' }];

	const score = buildScore(c, { url: 'https://example.com/' });
	const slugs = score.typography.families.map((f) => f.slug);

	assert.equal(slugs.length, 3);
	assert.equal(new Set(slugs).size, slugs.length, `duplicate slug in ${slugs.join(', ')}`);
});

test('buildScore drops declared faces the page never renders', () => {
	const c = census();
	c.fontFaces = [
		{ family: 'Anton', weight: '400' },
		{ family: 'Inter', weight: '400' },
	];
	for (const element of c.elements) element.style.fontFamily = 'Inter, system-ui, sans-serif';

	const score = buildScore(c, { url: 'https://example.com/' });

	assert.deepEqual(score.typography.families.map((f) => f.stack[0]), ['Inter']);
});

test('buildScore keeps the declared list when nothing matches what renders', () => {
	const c = census();
	c.fontFaces = [{ family: 'Anton', weight: '400' }];
	for (const element of c.elements) element.style.fontFamily = 'system-ui, sans-serif';

	const score = buildScore(c, { url: 'https://example.com/' });

	assert.deepEqual(score.typography.families.map((f) => f.stack[0]), ['Anton']);
});

test('buildScore puts the rendered body family first', () => {
	const c = census();
	c.fontFaces = [{ family: 'Anton', weight: '400' }, { family: 'Inter', weight: '400' }];
	c.elements[1].style.fontFamily = 'Inter, sans-serif';

	const score = buildScore(c, { url: 'https://example.com/' });

	assert.equal(score.typography.families[0].stack[0], 'Inter');
});

test('buildScore carries the page custom properties through', () => {
	const score = buildScore(census(), { url: 'https://example.com/' });

	assert.equal(score.customProperties['--brand'], '#0d66cc');
});

test('buildScore gives an empty object when the page has no custom properties', () => {
	const score = buildScore(census({ customProps: undefined }), { url: 'https://example.com/' });

	assert.deepEqual(score.customProperties, {});
});

test('buildScore lists font families from @font-face rules', () => {
	const score = buildScore(census(), { url: 'https://example.com/' });

	assert.equal(score.typography.families.length, 1);
	assert.deepEqual(score.typography.families[0].stack, ['Inter', 'system-ui', 'sans-serif']);
	assert.deepEqual(score.typography.families[0].weights, ['400']);
});

test('buildScore warns when cross-origin stylesheets could not be read', () => {
	const score = buildScore(census({ stylesheetErrors: 3 }), { url: 'https://example.com/' });

	assert.equal(score.meta.warnings.length, 1);
	assert.match(score.meta.warnings[0], /cross-origin/);
});

test('buildScore adds no warning when every stylesheet was readable', () => {
	const score = buildScore(census({ stylesheetErrors: 0 }), { url: 'https://example.com/' });

	assert.deepEqual(score.meta.warnings, []);
});

test('buildScore carries the layout widths through', () => {
	const score = buildScore(census(), { url: 'https://example.com/' });

	assert.equal(score.layout.contentSize, 720);
	assert.deepEqual(score.layout.breakpoints, [768]);
});

test('unsafe custom properties and font families are dropped, not carried into the score', () => {
	const score = buildScore(
		census({
			customProps: {
				'--brand': '#0d66cc</style><script>alert(1)</script>',
				'--bg': 'url(javascript:alert(1))',
				'--ok': '#0d66cc',
				'--bad name': '1px',
			},
			fontFaces: [
				{ family: 'Evil</style><script>', weight: '400', style: 'normal' },
				{ family: "'Inter'", weight: '400', style: 'normal' },
			],
		}),
		{ url: 'https://example.com/' }
	);

	assert.deepEqual(score.customProperties, { '--ok': '#0d66cc' });
	assert.ok(score.meta.warnings.some((w) => /rejected as unsafe/.test(w)));
	assert.ok(!JSON.stringify(score.customProperties).includes('<'));
	assert.ok(score.typography.families.every((f) => !f.stack[0].includes('<')));
});
