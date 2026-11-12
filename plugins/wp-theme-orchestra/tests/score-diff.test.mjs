import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '..', 'skills', 'wp-theme-orchestra', 'scripts', 'score-diff.mjs');

function tokens(hex = '#0d66cc', layout = { contentSize: 680, wideSize: 1160 }) {
	return {
		color: { brand: { hex } },
		typography: { scale: [{ slug: 'body', px: 16 }] },
		spacing: { scale: [{ slug: 'md', px: 16 }], base: 10 },
		layout,
	};
}

function writeTemp(files) {
	const dir = mkdtempSync(join(tmpdir(), 'wpo-diff-'));
	const paths = {};
	for (const [name, content] of Object.entries(files)) {
		paths[name] = join(dir, name);
		writeFileSync(paths[name], typeof content === 'string' ? content : JSON.stringify(content));
	}
	return { dir, paths };
}

function run(args) {
	try {
		const stdout = execFileSync('node', [CLI, ...args], { encoding: 'utf8' });
		return { code: 0, json: JSON.parse(stdout) };
	} catch (err) {
		return { code: err.status ?? 1, json: JSON.parse(err.stdout || '{}') };
	}
}

test('identical scores report no drift', (t) => {
	const { dir, paths } = writeTemp({ 'a.json': tokens(), 'b.json': tokens() });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run([paths['a.json'], paths['b.json']]);

	assert.equal(code, 0);
	assert.equal(json.ok, true);
	assert.deepEqual(json.drifts, []);
});

test('a drifted colour is reported without failing a structurally sound build', (t) => {
	const { dir, paths } = writeTemp({ 'a.json': tokens('#0d66cc'), 'b.json': tokens('#0b5bb5') });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run([paths['a.json'], paths['b.json']]);

	// Colour membership cannot distinguish a deliberate substitution from a
	// regression, so it is reported and the structure gates the exit code.
	assert.equal(code, 0);
	assert.equal(json.ok, true);
	assert.equal(json.comparison.colourCoverage, 0);
	assert.equal(json.drifts[0].slug, 'brand');
});

test('a layout mismatch fails the build', (t) => {
	const { dir, paths } = writeTemp({
		'a.json': tokens('#0d66cc', { contentSize: 680, wideSize: 1160 }),
		'b.json': tokens('#0d66cc', { contentSize: 720, wideSize: 1440 }),
	});
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run([paths['a.json'], paths['b.json']]);

	assert.equal(code, 1);
	assert.equal(json.ok, false);
	assert.equal(json.comparison.layout.contentSize.match, false);
});

test('the report includes value-level coverage alongside the slug diff', (t) => {
	const { dir, paths } = writeTemp({ 'a.json': tokens(), 'b.json': tokens() });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run([paths['a.json'], paths['b.json']]);

	assert.equal(json.comparison.colourCoverage, 1);
	assert.equal(json.comparison.typeCoverage, 1);
	assert.ok('layout' in json.comparison);
});

test('renamed slugs with identical values report full coverage', (t) => {
	const renamed = {
		...tokens(),
		color: { accent: { hex: '#0d66cc' } },
		typography: { scale: [{ slug: 'text', px: 16 }] },
		spacing: { scale: [{ slug: 'gutter', px: 16 }] },
	};
	const { dir, paths } = writeTemp({ 'a.json': tokens(), 'b.json': renamed });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { json } = run([paths['a.json'], paths['b.json']]);

	assert.equal(json.comparison.colourCoverage, 1);
	assert.equal(json.comparison.typeCoverage, 1);
});

test('an unreadable file exits 2 with an error message', (t) => {
	const { dir, paths } = writeTemp({ 'a.json': tokens() });
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const { code, json } = run([paths['a.json'], join(dir, 'nope.json')]);

	assert.equal(code, 2);
	assert.match(json.error, /nope\.json/);
});
