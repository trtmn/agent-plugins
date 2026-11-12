import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '..', 'skills', 'wp-theme-orchestra', 'scripts', 'scaffold-theme.mjs');

function run(args) {
	try {
		const stdout = execFileSync('node', [CLI, ...args], { encoding: 'utf8', stdio: 'pipe' });
		return { code: 0, json: JSON.parse(stdout) };
	} catch (err) {
		return { code: err.status ?? 1, json: JSON.parse(err.stdout || '{}') };
	}
}

function tempRoot() {
	return mkdtempSync(join(tmpdir(), 'wpo-scaffold-'));
}

test('scaffold creates the block-theme skeleton', (t) => {
	const root = tempRoot();
	t.after(() => rmSync(root, { recursive: true, force: true }));

	const { code, json } = run(['--slug', 'acme-site', '--name', 'Acme Site', '--out', root]);

	assert.equal(code, 0);
	assert.equal(json.ok, true);

	const theme = join(root, 'acme-site');
	for (const path of ['style.css', 'theme.json', 'functions.php', 'templates', 'parts', 'patterns', 'blocks', 'styles', 'assets/css']) {
		assert.ok(existsSync(join(theme, path)), `missing ${path}`);
	}
});

test('scaffold writes a style.css header that names the text domain', (t) => {
	const root = tempRoot();
	t.after(() => rmSync(root, { recursive: true, force: true }));

	run(['--slug', 'acme-site', '--name', 'Acme Site', '--out', root]);

	const css = readFileSync(join(root, 'acme-site', 'style.css'), 'utf8');
	assert.match(css, /Theme Name: Acme Site/);
	assert.match(css, /Text Domain: acme-site/);
	assert.match(css, /Version: 1\.0\.0/);
});

test('scaffold writes a theme.json at the current schema version', (t) => {
	const root = tempRoot();
	t.after(() => rmSync(root, { recursive: true, force: true }));

	run(['--slug', 'acme-site', '--name', 'Acme Site', '--out', root]);

	const doc = JSON.parse(readFileSync(join(root, 'acme-site', 'theme.json'), 'utf8'));
	assert.equal(doc.version, 3);
	assert.equal(doc.$schema, 'https://schemas.wp.org/trunk/theme.json');
});

test('scaffold does not nest a landmark inside template-part', (t) => {
	const root = tempRoot();
	t.after(() => rmSync(root, { recursive: true, force: true }));

	run(['--slug', 'acme-site', '--name', 'Acme Site', '--out', root]);

	const template = readFileSync(join(root, 'acme-site', 'templates', 'index.html'), 'utf8');
	const header = readFileSync(join(root, 'acme-site', 'parts', 'header.html'), 'utf8');

	// The part already declares <header>; asking template-part to emit another
	// one nests a banner landmark inside a banner landmark, which axe flags as
	// landmark-no-duplicate-banner and landmark-banner-is-top-level.
	assert.match(header, /<header/);
	assert.ok(
		!template.includes('"tagName":"header"'),
		'template-part must not re-tag the part that already contains <header>'
	);
	assert.ok(
		!template.includes('"tagName":"footer"'),
		'template-part must not re-tag the part that already contains <footer>'
	);
});

test('scaffold records a parent theme when one is given', (t) => {
	const root = tempRoot();
	t.after(() => rmSync(root, { recursive: true, force: true }));

	run(['--slug', 'acme-child', '--name', 'Acme Child', '--out', root, '--parent', 'twentytwentyfive']);

	const css = readFileSync(join(root, 'acme-child', 'style.css'), 'utf8');
	assert.match(css, /Template: twentytwentyfive/);
});

test('scaffold refuses to overwrite an existing theme without --force', (t) => {
	const root = tempRoot();
	t.after(() => rmSync(root, { recursive: true, force: true }));

	run(['--slug', 'acme-site', '--name', 'Acme Site', '--out', root]);
	const second = run(['--slug', 'acme-site', '--name', 'Acme Site', '--out', root]);

	assert.equal(second.code, 1);
	assert.match(second.json.error, /exists/i);
});

test('scaffold exits 2 without a slug', (t) => {
	const root = tempRoot();
	t.after(() => rmSync(root, { recursive: true, force: true }));

	const { code } = run(['--name', 'Acme Site', '--out', root]);

	assert.equal(code, 2);
});

test('scaffold rejects an invalid slug', (t) => {
	const root = tempRoot();
	t.after(() => rmSync(root, { recursive: true, force: true }));

	const { code } = run(['--slug', 'Acme Site!', '--out', root]);

	assert.equal(code, 2);
});

test('a freshly scaffolded theme passes the validator', (t) => {
	const root = tempRoot();
	t.after(() => rmSync(root, { recursive: true, force: true }));

	run(['--slug', 'acme-site', '--name', 'Acme Site', '--out', root]);

	const validate = join(HERE, '..', 'skills', 'wp-theme-orchestra', 'scripts', 'validate-theme.mjs');
	let result;
	try {
		const stdout = execFileSync('node', [validate, join(root, 'acme-site')], { encoding: 'utf8' });
		result = JSON.parse(stdout);
	} catch (err) {
		result = JSON.parse(err.stdout || '{}');
	}

	assert.equal(result.ok, true, `validator issues: ${JSON.stringify(result.issues)}`);
});
