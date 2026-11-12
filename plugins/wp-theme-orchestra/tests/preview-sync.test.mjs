import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, '..', 'skills', 'wp-theme-orchestra', 'scripts', 'preview-sync.sh');

function run(args) {
	try {
		const stdout = execFileSync('bash', [SCRIPT, ...args], { encoding: 'utf8', stdio: 'pipe' });
		return { code: 0, stdout, stderr: '' };
	} catch (err) {
		return { code: err.status, stdout: err.stdout || '', stderr: err.stderr || '' };
	}
}

function makeTheme() {
	const dir = mkdtempSync(join(tmpdir(), 'wpo-preview-'));
	mkdirSync(join(dir, 'templates'), { recursive: true });
	writeFileSync(join(dir, 'theme.json'), '{"version":3}');
	return dir;
}

test('preview-sync prints usage and exits 2 with no arguments', () => {
	const result = run([]);

	assert.equal(result.code, 2);
	assert.match(result.stderr, /usage/i);
});

test('preview-sync exits 2 when the theme directory does not exist', () => {
	const result = run(['/nonexistent/theme', 'some-container']);

	assert.equal(result.code, 2);
	assert.match(result.stderr, /not a directory|does not exist/i);
});

test('preview-sync --dry-run reports the commands without running them', (t) => {
	const theme = makeTheme();
	t.after(() => rmSync(theme, { recursive: true, force: true }));

	const result = run([theme, 'fixture-container', '--dry-run', '--slug', 'acme-site']);

	assert.equal(result.code, 0);
	const summary = JSON.parse(result.stdout);
	assert.equal(summary.ok, true);
	assert.equal(summary.dryRun, true);
	assert.equal(summary.container, 'fixture-container');
	assert.equal(summary.slug, 'acme-site');
	assert.ok(summary.commands.some((c) => c.includes('docker cp')));
	assert.ok(summary.commands.some((c) => c.includes('wp theme activate acme-site')));
	// Docker containers commonly run wp-cli as root, where it refuses to start
	// without --allow-root. The flag is accepted when it is not needed too.
	assert.ok(
		summary.commands.some((c) => c.includes('--allow-root')),
		'wp commands must pass --allow-root so they work in a root container'
	);
});
