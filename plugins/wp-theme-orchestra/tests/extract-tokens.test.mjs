import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '..', 'skills', 'wp-theme-orchestra', 'scripts', 'extract-tokens.mjs');

const FIXTURE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Fixture</title>
<style>
  :root { --brand: #0d66cc; }
  body {
    margin: 0;
    background: #ffffff;
    color: #111827;
    font-family: Inter, system-ui, sans-serif;
    font-size: 16px;
    line-height: 24px;
  }
  h1 { font-size: 48px; line-height: 56px; margin: 32px 0 16px; }
  p  { max-width: 720px; margin: 0 0 16px; }
  .card { background: #f3f4f6; border-radius: 8px; padding: 24px; box-shadow: 0 1px 2px rgba(0,0,0,.08); }
  button { background: #0d66cc; color: #ffffff; padding: 12px 24px; border: 0; border-radius: 4px; }
</style>
</head>
<body>
  <main>
    <section><h1>A headline</h1><p>Supporting copy long enough to register as body text on the page.</p><button>Get started</button></section>
    <section class="card"><p>Second section body copy that also needs to be measurable.</p></section>
  </main>
</body>
</html>
`;

test('extract-tokens descends a wrapper element to find the real sections', { timeout: 180_000 }, (t) => {
	const dir = mkdtempSync(join(tmpdir(), 'wpo-wrapped-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const page = join(HERE, 'fixtures', 'wrapped.html');
	const out = join(dir, 'score');

	execFileSync('node', [CLI, pathToFileURL(page).href, '--out', out, '--viewports', '1440'], {
		encoding: 'utf8',
		timeout: 170_000,
	});

	const sectionMap = readFileSync(join(out, 'section-map.md'), 'utf8');
	const entries = (sectionMap.match(/^\d+\. `/gm) || []).length;

	assert.ok(entries >= 3, `expected at least three sections, section-map had ${entries}:\n${sectionMap}`);

	const sectionShots = readdirSync(join(out, 'screenshots', 'sections'));
	assert.ok(sectionShots.length >= 3, `expected per-section screenshots, got ${sectionShots.join(', ')}`);
});

test('extract-tokens writes a score and screenshots for a local page', { timeout: 180_000 }, (t) => {
	const dir = mkdtempSync(join(tmpdir(), 'wpo-extract-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const page = join(dir, 'index.html');
	writeFileSync(page, FIXTURE);
	const out = join(dir, 'score');

	const stdout = execFileSync(
		'node',
		[CLI, pathToFileURL(page).href, '--out', out, '--viewports', '1440'],
		{ encoding: 'utf8', timeout: 170_000 }
	);

	const summary = JSON.parse(stdout);
	assert.equal(summary.ok, true);

	const tokens = JSON.parse(readFileSync(join(out, 'design-tokens.json'), 'utf8'));
	assert.ok(Object.keys(tokens.color).length >= 3, 'expected at least three colours');
	assert.ok(tokens.typography.scale.some((s) => s.slug === 'body'), 'expected a body type token');
	assert.equal(tokens.layout.contentSize > 0, true);

	const colours = Object.values(tokens.color).map((c) => c.hex);
	assert.ok(colours.includes('#0d66cc'), `expected brand colour, got ${colours.join(', ')}`);
	assert.ok(colours.includes('#ffffff'), `expected canvas colour, got ${colours.join(', ')}`);

	const roles = Object.values(tokens.color).map((c) => c.role);
	assert.ok(roles.includes('canvas'), `expected a canvas role, got ${roles.join(', ')}`);

	assert.equal(tokens.typography.scale.find((s) => s.slug === 'h1').px, 48);
	assert.ok(tokens.a11y.contrastPairs.length >= 1, 'expected a contrast pair');

	assert.ok(existsSync(join(out, 'screenshots', 'desktop-1440.png')), 'expected a desktop screenshot');

	const sectionMap = readFileSync(join(out, 'section-map.md'), 'utf8');
	assert.match(sectionMap, /A headline/);
	// Captured page text reaches agents, so the file must say what it is.
	assert.match(sectionMap, /untrusted data/i);

	const inventory = readFileSync(join(out, 'component-inventory.md'), 'utf8');
	assert.match(inventory, /button/i);
	// The inventory must match the column shape the analyst is told to author,
	// or the file has to be thrown away and rewritten rather than refined.
	assert.match(inventory, /\| Component \| Variants \| Realised as \|/);

	assert.ok(existsSync(join(out, 'fonts.json')), 'expected fonts.json');
});
