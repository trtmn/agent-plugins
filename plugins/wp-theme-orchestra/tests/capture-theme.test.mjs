import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '..', 'skills', 'wp-theme-orchestra', 'scripts', 'capture-theme.mjs');
const FIXTURE = pathToFileURL(join(HERE, 'fixtures', 'index.html')).href;

test('capture-theme screenshots every requested viewport', { timeout: 180_000 }, (t) => {
	const dir = mkdtempSync(join(tmpdir(), 'wpo-capture-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const stdout = execFileSync('node', [CLI, FIXTURE, '--out', dir, '--viewports', '390,1440'], {
		encoding: 'utf8',
		timeout: 170_000,
	});

	const summary = JSON.parse(stdout);
	assert.equal(summary.ok, true);
	assert.deepEqual(summary.viewports.map((v) => v.width), [390, 1440]);

	for (const viewport of summary.viewports) {
		assert.ok(existsSync(viewport.path), `missing screenshot ${viewport.path}`);
	}
});

test('capture-theme captures the full page, not just the viewport', { timeout: 180_000 }, (t) => {
	const dir = mkdtempSync(join(tmpdir(), 'wpo-capture-full-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const wrapped = pathToFileURL(join(HERE, 'fixtures', 'wrapped.html')).href;
	const stdout = execFileSync('node', [CLI, wrapped, '--out', dir, '--viewports', '375'], {
		encoding: 'utf8',
		timeout: 170_000,
	});

	const { viewports } = JSON.parse(stdout);
	const png = readFileSync(viewports[0].path);
	// IHDR: width at byte 16, height at byte 20, big-endian.
	const height = png.readUInt32BE(20);

	assert.ok(height > 900, `expected a full-page capture taller than the 900px viewport, got ${height}px`);
});

test('capture-theme flattens the accessibility audit when asked', { timeout: 180_000 }, (t) => {
	const dir = mkdtempSync(join(tmpdir(), 'wpo-capture-a11y-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const stdout = execFileSync('node', [CLI, FIXTURE, '--out', dir, '--viewports', '375', '--a11y'], {
		encoding: 'utf8',
		timeout: 170_000,
	});

	const { a11y } = JSON.parse(stdout);
	assert.ok(a11y, 'expected an a11y result');
	assert.equal(a11y.ok, true);
	assert.ok(Array.isArray(a11y.violations), 'expected a violations array');
	assert.ok(a11y.counts && typeof a11y.counts.violations === 'number', 'expected axe counts');
});

test('capture-theme reports a usage error with no url', (t) => {
	let result;
	try {
		execFileSync('node', [CLI], { encoding: 'utf8', stdio: 'pipe' });
		result = { code: 0, stdout: '', stderr: '' };
	} catch (err) {
		result = { code: err.status, stdout: err.stdout || '', stderr: err.stderr || '' };
	}

	assert.equal(result.code, 2);
	assert.match(result.stderr, /usage/i);
});
