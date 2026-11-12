import { test } from 'node:test';
import assert from 'node:assert/strict';

import { collectPresetSlugs, missingPresets, themeJsonIssues, hardcodedColors } from '../skills/wp-theme-orchestra/scripts/lib/theme.mjs';

function themeJson(overrides = {}) {
	return {
		$schema: 'https://schemas.wp.org/trunk/theme.json',
		version: 3,
		settings: {
			color: { defaultPalette: false, palette: [{ name: 'Brand', slug: 'brand', color: '#000' }] },
			typography: {
				defaultFontSizes: false,
				fontFamilies: [{ name: 'Inter', slug: 'inter', fontFamily: 'Inter, sans-serif' }],
				fontSizes: [{ name: 'Body', slug: 'body', size: '1rem' }],
			},
			spacing: { defaultSpacingSizes: false, spacingSizes: [{ name: 'SM', slug: 'sm', size: '0.5rem' }] },
			border: { radiusSizes: [{ name: 'SM', slug: 'sm', size: '4px' }] },
			shadow: { presets: [{ name: 'SM', slug: 'sm', shadow: '0 1px 2px #0001' }] },
		},
		...overrides,
	};
}

test('collectPresetSlugs reads every preset family', () => {
	const slugs = collectPresetSlugs(themeJson());

	assert.deepEqual(slugs.color, ['brand']);
	assert.deepEqual(slugs.fontFamily, ['inter']);
	assert.deepEqual(slugs.fontSize, ['body']);
	assert.deepEqual(slugs.spacing, ['sm']);
	assert.deepEqual(slugs.radius, ['sm']);
	assert.deepEqual(slugs.shadow, ['sm']);
});

test('collectPresetSlugs tolerates a theme.json with no presets', () => {
	const slugs = collectPresetSlugs({ version: 3 });

	assert.deepEqual(slugs.color, []);
	assert.deepEqual(slugs.spacing, []);
});

test('missingPresets reports a blueprint slug the theme never defines', () => {
	const blueprint = { presets: { color: ['brand', 'accent'], spacing: ['sm'] } };

	const missing = missingPresets(themeJson(), blueprint);

	assert.deepEqual(missing, [{ type: 'color', slug: 'accent' }]);
});

test('missingPresets returns nothing when every slug is present', () => {
	const blueprint = { presets: { color: ['brand'], fontSize: ['body'] } };

	assert.deepEqual(missingPresets(themeJson(), blueprint), []);
});

test('themeJsonIssues accepts a valid file', () => {
	assert.deepEqual(themeJsonIssues(themeJson()), []);
});

test('themeJsonIssues flags a version other than 3', () => {
	const issues = themeJsonIssues(themeJson({ version: 2 }));

	assert.ok(issues.some((i) => i.path === 'version'));
});

test('themeJsonIssues flags a missing $schema', () => {
	const issues = themeJsonIssues(themeJson({ $schema: undefined }));

	assert.ok(issues.some((i) => i.path === '$schema'));
});

test('themeJsonIssues flags default presets left enabled', () => {
	const doc = themeJson();
	doc.settings.color.defaultPalette = true;

	const issues = themeJsonIssues(doc);

	assert.ok(issues.some((i) => i.path === 'settings.color.defaultPalette'));
});

test('hardcodedColors finds hex literals in CSS', () => {
	const found = hardcodedColors('a { color: #ff0000; }');

	assert.equal(found.length, 1);
	assert.equal(found[0].hex, '#ff0000');
	assert.equal(found[0].line, 1);
});

test('hardcodedColors ignores comments and preset var() references', () => {
	const css = `/* #deadbe */\na { color: var(--wp--preset--color--brand); }`;

	assert.deepEqual(hardcodedColors(css), []);
});

test('hardcodedColors reports the line of each literal', () => {
	const css = `a {}\nb { color: #111111; }\n`;

	assert.equal(hardcodedColors(css)[0].line, 2);
});
