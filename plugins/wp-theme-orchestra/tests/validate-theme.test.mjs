import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '..', 'skills', 'wp-theme-orchestra', 'scripts', 'validate-theme.mjs');

const STYLE_CSS = `/*
Theme Name: Fixture
Version: 1.0.0
Text Domain: fixture
Requires at least: 6.6
Tested up to: 7.1
License: GPL-2.0-or-later
*/
`;

const THEME_JSON = JSON.stringify(
	{
		$schema: 'https://schemas.wp.org/trunk/theme.json',
		version: 3,
		settings: {
			color: { defaultPalette: false, palette: [{ name: 'Brand', slug: 'brand', color: '#0d66cc' }] },
			typography: {
				defaultFontSizes: false,
				fontFamilies: [{ name: 'Inter', slug: 'inter', fontFamily: 'Inter, sans-serif' }],
				fontSizes: [{ name: 'Body', slug: 'body', size: '1rem' }],
			},
		},
	},
	null,
	2
);

function makeTheme(files = {}) {
	const dir = mkdtempSync(join(tmpdir(), 'wpo-'));
	const base = {
		'style.css': STYLE_CSS,
		'theme.json': THEME_JSON,
		'templates/index.html': '<!-- wp:paragraph -->\n<p>Hello</p>\n<!-- /wp:paragraph -->\n',
		...files,
	};
	for (const [path, content] of Object.entries(base)) {
		if (content === null) continue;
		const full = join(dir, path);
		mkdirSync(dirname(full), { recursive: true });
		writeFileSync(full, content);
	}
	return dir;
}

function run(dir, args = []) {
	try {
		const stdout = execFileSync('node', [CLI, dir, ...args], { encoding: 'utf8' });
		return { code: 0, json: JSON.parse(stdout) };
	} catch (err) {
		return { code: err.status ?? 1, json: JSON.parse(err.stdout || '{}') };
	}
}

function codes(json) {
	return (json.issues || []).map((issue) => issue.code);
}

test('a well-formed theme validates cleanly', (t) => {
	const dir = makeTheme();
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 0);
	assert.equal(json.ok, true);
	assert.deepEqual(json.issues, []);
});

test('a missing theme.json is reported', (t) => {
	const dir = makeTheme({ 'theme.json': null });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 1);
	assert.ok(codes(json).includes('missing-file'));
});

test('a missing templates/index.html is reported', (t) => {
	const dir = makeTheme({ 'templates/index.html': null });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('missing-file'));
	assert.ok(json.issues.some((i) => i.path === 'templates/index.html'));
});

test('PHP inside a template is reported', (t) => {
	const dir = makeTheme({ 'templates/page.html': '<p><?php echo 1; ?></p>\n' });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 1);
	assert.ok(codes(json).includes('php-in-template'));
});

test('an unclosed block delimiter is reported', (t) => {
	const dir = makeTheme({ 'templates/page.html': '<!-- wp:group -->\n<div></div>\n' });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('unclosed-block'));
});

test('an unknown core block name is reported', (t) => {
	const dir = makeTheme({ 'templates/page.html': '<!-- wp:paragaph -->\n<p>x</p>\n<!-- /wp:paragaph -->\n' });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('unknown-block'));
});

test('a theme.json with the wrong version is reported', (t) => {
	const broken = JSON.parse(THEME_JSON);
	broken.version = 2;
	const dir = makeTheme({ 'theme.json': JSON.stringify(broken) });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('theme-json-structure'));
});

test('a hardcoded hex in a stylesheet is reported', (t) => {
	const dir = makeTheme({ 'assets/css/global.css': 'a { color: #ff0000; }\n' });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('hardcoded-color'));
});

test('a style.css without a Text Domain is reported', (t) => {
	const dir = makeTheme({ 'style.css': '/*\nTheme Name: Fixture\n*/\n' });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('style-css-header'));
});

test('a block.json missing required metadata is reported', (t) => {
	const dir = makeTheme({
		'blocks/badge/block.json': JSON.stringify({ name: 'fixture/badge', title: 'Badge', category: 'design' }),
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 1);
	assert.ok(codes(json).includes('block-manifest'));
	assert.ok(json.issues.some((i) => i.message.includes('apiVersion')));
	assert.ok(json.issues.some((i) => i.message.includes('textdomain')));
});

test('a complete block.json passes', (t) => {
	const dir = makeTheme({
		'blocks/badge/block.json': JSON.stringify({
			apiVersion: 3,
			name: 'fixture/badge',
			title: 'Badge',
			category: 'design',
			textdomain: 'fixture',
		}),
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 0);
	assert.ok(!codes(json).includes('block-manifest'));
});

test('an unescaped echo in render.php is reported', (t) => {
	const dir = makeTheme({
		'blocks/badge/render.php': '<?php\necho $attributes["label"];\n',
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('unescaped-output'));
});

test('an escaped echo in render.php is accepted', (t) => {
	const dir = makeTheme({
		'blocks/badge/render.php': '<?php\necho esc_html( $attributes["label"] );\n',
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 0);
	assert.ok(!codes(json).includes('unescaped-output'));
});

test('an apiVersion of 0 or null is reported', (t) => {
	const base = { name: 'fixture/b', title: 'B', category: 'design', textdomain: 'fixture' };
	const dir = makeTheme({
		'blocks/a/block.json': JSON.stringify({ ...base, apiVersion: 0 }),
		'blocks/b/block.json': JSON.stringify({ ...base, apiVersion: null }),
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(json.issues.filter((i) => i.code === 'block-manifest' && i.message.includes('apiVersion')).length >= 2);
});

test('an unnamespaced block name is reported', (t) => {
	const dir = makeTheme({
		'blocks/a/block.json': JSON.stringify({
			apiVersion: 3,
			name: 'badge',
			title: 'B',
			category: 'design',
			textdomain: 'fixture',
		}),
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(json.issues.some((i) => i.code === 'block-manifest' && i.message.includes('namespace')));
});

test('a file named *-block.json is not treated as a manifest', (t) => {
	const dir = makeTheme({ 'blocks/legacy-block.json': JSON.stringify({ generated: true }) });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 0);
	assert.ok(!codes(json).includes('block-manifest'));
});

test('a pattern referencing an unregistered block is reported', (t) => {
	const dir = makeTheme({
		'patterns/hero.php': `<?php
/**
 * Title: Hero
 * Slug: fixture/hero
 */
?>
<!-- wp:fixture/nope /-->
`,
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('unknown-block'));
});

test('PHP inside pattern markup is not reported as php-in-template', (t) => {
	const dir = makeTheme({
		'patterns/hero.php': `<?php
/**
 * Title: Hero
 * Slug: fixture/hero
 */
?>
<!-- wp:image {"url":"<?php echo esc_url( 'https://example.com/a.png' ); ?>"} /-->
`,
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 0);
	assert.ok(!codes(json).includes('php-in-template'));
});

test('a close delimiter hidden inside PHP does not count', (t) => {
	const dir = makeTheme({
		'patterns/hero.php': `<?php
/**
 * Title: Hero
 * Slug: fixture/hero
 */
?>
<!-- wp:group -->
<div>
<?php /* <!-- /wp:group --> */ ?>
</div>
`,
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('unclosed-block'));
});

test('block markup inside a PHP string is not treated as a block', (t) => {
	const dir = makeTheme({
		'patterns/hero.php': `<?php
/**
 * Title: Hero
 * Slug: fixture/hero
 */
echo esc_html( '<!-- wp:bogus -->' );
?>
<!-- wp:paragraph --><p>x</p><!-- /wp:paragraph -->
`,
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 0);
	assert.ok(!codes(json).includes('unknown-block'));
});

test('a pattern with no closing PHP tag is still validated', (t) => {
	const dir = makeTheme({ 'patterns/hero.php': '<!-- wp:fixture/nope /-->\n' });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('unknown-block'));
});

test('--blueprint reports a preset slug the theme never defines', (t) => {
	const dir = makeTheme();
	const blueprint = join(dir, 'blueprint.json');
	writeFileSync(blueprint, JSON.stringify({ presets: { color: ['brand', 'accent'] } }));
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir, ['--blueprint', blueprint]);

	assert.equal(code, 1);
	assert.ok(codes(json).includes('missing-preset'));
	assert.ok(json.issues.some((i) => i.message.includes('accent')));
});

test('--blueprint passes when every slug is defined', (t) => {
	const dir = makeTheme();
	const blueprint = join(dir, 'blueprint.json');
	writeFileSync(blueprint, JSON.stringify({ presets: { color: ['brand'], fontSize: ['body'] } }));
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir, ['--blueprint', blueprint]);

	assert.equal(code, 0);
	assert.ok(!codes(json).includes('missing-preset'));
});

test('two h1s in one template are reported', (t) => {
	const dir = makeTheme({
		'templates/page.html': [
			'<!-- wp:heading {"level":1} --><h1>One</h1><!-- /wp:heading -->',
			'<!-- wp:heading {"level":1} --><h1>Two</h1><!-- /wp:heading -->',
		].join('\n'),
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('heading-order'));
});

test('a skipped heading level is reported', (t) => {
	const dir = makeTheme({
		'templates/page.html': [
			'<!-- wp:heading {"level":1} --><h1>One</h1><!-- /wp:heading -->',
			'<!-- wp:heading {"level":3} --><h3>Three</h3><!-- /wp:heading -->',
		].join('\n'),
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(codes(json).includes('heading-order'));
});

test('a well-ordered heading sequence is accepted', (t) => {
	const dir = makeTheme({
		'templates/page.html': [
			'<!-- wp:heading {"level":1} --><h1>One</h1><!-- /wp:heading -->',
			'<!-- wp:heading {"level":2} --><h2>Two</h2><!-- /wp:heading -->',
			'<!-- wp:heading {"level":3} --><h3>Three</h3><!-- /wp:heading -->',
		].join('\n'),
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 0);
	assert.ok(!codes(json).includes('heading-order', `unexpected: ${JSON.stringify(json.issues)}`));
});

test('a template-part with no matching part file is reported', (t) => {
	const dir = makeTheme({
		'templates/page.html': '<!-- wp:template-part {"slug":"sidebar","tagName":"aside"} /-->\n',
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 1);
	assert.ok(codes(json).includes('missing-template-part'));
	assert.ok(json.issues.some((i) => i.message.includes('sidebar')));
});

test('a template-part with a matching part file is accepted', (t) => {
	const dir = makeTheme({
		'templates/page.html': '<!-- wp:template-part {"slug":"header","tagName":"header"} /-->\n',
		'parts/header.html': '<!-- wp:site-title /-->\n',
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 0);
	assert.ok(!codes(json).includes('missing-template-part'));
});

test('a hardcoded colour is advisory by default', (t) => {
	const dir = makeTheme({ 'assets/css/global.css': 'a { color: #ff0000; }\n' });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 0);
	assert.equal(json.ok, true);
	assert.ok(codes(json).includes('hardcoded-color'), 'the issue is still reported');
});

test('--strict turns a hardcoded colour into a failure', (t) => {
	const dir = makeTheme({ 'assets/css/global.css': 'a { color: #ff0000; }\n' });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir, ['--strict']);

	assert.equal(code, 1);
	assert.equal(json.ok, false);
	assert.equal(json.strict, true);
});

test('a theme-local block registered under blocks/ is accepted', (t) => {
	const dir = makeTheme({
		'templates/page.html': '<!-- wp:fixture/hero /-->\n',
		'blocks/hero/block.json': JSON.stringify({
			apiVersion: 3,
			name: 'fixture/hero',
			title: 'Hero',
			category: 'design',
			textdomain: 'fixture',
		}),
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 0);
	assert.equal(json.ok, true);
	assert.ok(!codes(json).includes('unknown-block'));
});

test('a "<" in a theme.json string fails (style-block breakout)', (t) => {
	const doc = JSON.parse(THEME_JSON);
	doc.settings = { color: { palette: [{ slug: 'x', name: 'X', color: '#0d66cc</style><script>alert(1)</script>' }] } };
	const dir = makeTheme({ 'theme.json': JSON.stringify(doc) });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 1);
	assert.ok(codes(json).includes('unsafe-string'));
});

test('a "<" in a style variation fails', (t) => {
	const dir = makeTheme({ 'styles/evil.json': JSON.stringify({ version: 3, title: '</style>' }) });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 1);
	assert.ok(codes(json).includes('unsafe-string'));
});

test('PHP beyond escaped theme output in a pattern fails', (t) => {
	const dir = makeTheme({
		'patterns/evil.php': `<?php
/**
 * Title: Evil
 * Slug: fixture/evil
 */
system( $_GET['c'] );
?>
<!-- wp:paragraph --><p>x</p><!-- /wp:paragraph -->
`,
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run(dir);

	assert.equal(code, 1);
	assert.ok(codes(json).includes('pattern-php'));
});

test('allow-listed escaped output in a pattern is accepted', (t) => {
	const dir = makeTheme({
		'patterns/ok.php': `<?php
/**
 * Title: Ok
 * Slug: fixture/ok
 */
?>
<!-- wp:image --><figure class="wp-block-image"><img src="<?php echo esc_url( get_theme_file_uri( 'assets/a.jpg' ) ); ?>" alt="<?php esc_attr_e( 'A', 'fixture' ); ?>"/></figure><!-- /wp:image -->
`,
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run(dir);

	assert.ok(!codes(json).includes('pattern-php'));
});
