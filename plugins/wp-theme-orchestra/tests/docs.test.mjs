import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Prose is production code here: an agent that is told to run a path that does
// not exist fails at runtime, silently, in someone else's session. These tests
// are the only thing standing between a plausible sentence and a broken run.

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = join(HERE, '..');

function markdownFiles() {
	const files = [];
	for (const dir of ['skills/wp-theme-orchestra', 'agents', 'commands', '.']) {
		const absolute = join(PLUGIN_ROOT, dir);
		if (!existsSync(absolute)) continue;
		for (const entry of readdirSync(absolute, { recursive: true, withFileTypes: true })) {
			if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
			files.push(join(entry.parentPath || entry.path, entry.name));
		}
	}
	return [...new Set(files)];
}

function read(file) {
	return readFileSync(file, 'utf8');
}

test('every ${CLAUDE_PLUGIN_ROOT} path in a doc resolves', () => {
	const problems = [];

	for (const file of markdownFiles()) {
		for (const match of read(file).matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}([^\s`"'()]+)/g)) {
			const target = match[1].replace(/[.,;:]+$/, '');
			if (!existsSync(join(PLUGIN_ROOT, target))) problems.push(`${file}: ${target}`);
		}
	}

	assert.deepEqual(problems, [], `unresolvable plugin paths:\n${problems.join('\n')}`);
});

test('every <plugin-root> path in a doc resolves', () => {
	const problems = [];

	for (const file of markdownFiles()) {
		for (const match of read(file).matchAll(/<plugin-root>([^\s`"'()]+)/g)) {
			const target = match[1].replace(/[.,;:]+$/, '');
			if (!existsSync(join(PLUGIN_ROOT, target))) problems.push(`${file}: ${target}`);
		}
	}

	assert.deepEqual(problems, [], `unresolvable plugin paths:\n${problems.join('\n')}`);
});

test('every <skill-dir> path in a doc resolves', () => {
	const problems = [];

	for (const file of markdownFiles()) {
		for (const match of read(file).matchAll(/<skill-dir>([^\s`"'()]+)/g)) {
			const target = join(PLUGIN_ROOT, 'skills', 'wp-theme-orchestra', match[1].replace(/[.,;:]+$/, ''));
			if (!existsSync(target)) problems.push(`${file}: ${match[1]}`);
		}
	}

	assert.deepEqual(problems, [], `unresolvable skill paths:\n${problems.join('\n')}`);
});

test('every agent named in a doc exists in agents/', () => {
	const problems = [];

	for (const file of markdownFiles()) {
		for (const match of read(file).matchAll(/\bwp-orchestra-[a-z0-9-]+/g)) {
			const name = match[0];
			if (!existsSync(join(PLUGIN_ROOT, 'agents', `${name}.md`))) problems.push(`${file}: ${name}`);
		}
	}

	assert.deepEqual(problems, [], `agents referenced but missing:\n${problems.join('\n')}`);
});

test('every reference doc cited by a doc exists', () => {
	const problems = [];

	for (const file of markdownFiles()) {
		for (const match of read(file).matchAll(/references\/([a-z0-9-]+\.md)/g)) {
			const target = join(PLUGIN_ROOT, 'skills', 'wp-theme-orchestra', 'references', match[1]);
			if (!existsSync(target)) problems.push(`${file}: references/${match[1]}`);
		}
	}

	assert.deepEqual(problems, [], `reference docs cited but missing:\n${problems.join('\n')}`);
});

test('the plugin description matches the skill description verbatim', () => {
	const skill = read(join(PLUGIN_ROOT, 'skills', 'wp-theme-orchestra', 'SKILL.md'));
	const manifest = JSON.parse(read(join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json')));

	const match = skill.match(/^description:\s*"(.*?)"\s*$/m);
	assert.ok(match, 'SKILL.md has no description in its frontmatter');
	assert.equal(match[1].replace(/\\"/g, '"'), manifest.description);
});

test('every agent file has frontmatter whose name matches its filename', () => {
	const dir = join(PLUGIN_ROOT, 'agents');
	for (const entry of readdirSync(dir)) {
		if (!entry.endsWith('.md')) continue;
		const text = read(join(dir, entry));
		const name = text.match(/^name:\s*(\S+)/m);
		assert.ok(name, `${entry} has no name: in its frontmatter`);
		assert.equal(name[1], entry.replace(/\.md$/, ''), `${entry} name does not match its filename`);
		assert.ok(text.length < 10_000, `${entry} exceeds the 10k character budget`);
	}
});
