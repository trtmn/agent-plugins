import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, '..', 'skills', 'wp-theme-orchestra', 'scripts', 'check-deps.sh');

function run(env, shell = 'bash') {
	try {
		const stdout = execFileSync(shell, [SCRIPT], { encoding: 'utf8', stdio: 'pipe', env: env || process.env });
		return { code: 0, json: JSON.parse(stdout), stderr: '' };
	} catch (err) {
		return { code: err.status ?? 1, json: JSON.parse(err.stdout || '{}'), stderr: err.stderr || '' };
	}
}

test('check-deps reports every probed tool as JSON', () => {
	const { code, json } = run();

	assert.equal(code, 0);
	assert.equal(json.ok, true);
	assert.ok(Array.isArray(json.tools));
	assert.ok(json.tools.length >= 6, `expected at least six tools, got ${json.tools.length}`);

	for (const tool of json.tools) {
		assert.equal(typeof tool.name, 'string');
		assert.equal(typeof tool.found, 'boolean');
		assert.equal(typeof tool.install, 'string');
	}
});

test('check-deps names the required tools by name', () => {
	const { json } = run();
	const names = json.tools.map((t) => t.name).sort();

	assert.deepEqual(names, ['agent-browser', 'docker', 'node', 'npx', 'php', 'wp']);
});

test('check-deps fails loudly when a required tool is missing', () => {
	// Run a real shell with a PATH that has no node, php, wp or agent-browser.
	// /bin/bash exists on every macOS install, so the script runs for real.
	const { code, json } = run({ PATH: '/bin:/usr/bin' }, '/bin/bash');

	assert.equal(code, 1);
	assert.equal(json.ok, false);
	assert.ok(json.missingRequired.length > 0, 'expected at least one missing required tool');
	assert.ok(json.missingRequired.includes('node'), `expected node in ${JSON.stringify(json.missingRequired)}`);
	assert.ok(json.missingRequired.includes('agent-browser'));
});
