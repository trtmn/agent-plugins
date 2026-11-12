import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseBlocks, validateMarkup, coreBlockName } from '../skills/wp-theme-orchestra/scripts/lib/markup.mjs';

test('parseBlocks finds a single static block with balanced delimiters', () => {
	const html = `<!-- wp:paragraph -->
<p>Hello</p>
<!-- /wp:paragraph -->`;

	const blocks = parseBlocks(html);

	assert.equal(blocks.length, 1);
	assert.equal(blocks[0].name, 'paragraph');
	assert.equal(blocks[0].selfClosing, false);
	assert.equal(blocks[0].closed, true);
});

test('parseBlocks reads JSON attributes off the opening delimiter', () => {
	const html = `<!-- wp:heading {"level":1,"align":"wide"} -->
<h1 class="wp-block-heading">Title</h1>
<!-- /wp:heading -->`;

	const [block] = parseBlocks(html);

	assert.equal(block.attrs.level, 1);
	assert.equal(block.attrs.align, 'wide');
});

test('parseBlocks marks a self-closing dynamic block', () => {
	const [block] = parseBlocks('<!-- wp:post-content /-->');

	assert.equal(block.name, 'post-content');
	assert.equal(block.selfClosing, true);
	assert.equal(block.closed, true);
});

test('parseBlocks handles nested blocks', () => {
	const html = `<!-- wp:group -->
<div>
<!-- wp:paragraph -->
<p>x</p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:group -->`;

	const blocks = parseBlocks(html);

	assert.deepEqual(blocks.map((b) => b.name), ['group', 'paragraph']);
});

test('parseMarkup reports an unclosed block', () => {
	const result = validateMarkup('<!-- wp:group -->\n<div></div>');

	assert.equal(result.ok, false);
	assert.ok(result.issues.some((i) => i.code === 'unclosed-block' && i.message.includes('group')));
});

test('validateMarkup reports a stray closing delimiter', () => {
	const result = validateMarkup('<!-- /wp:paragraph -->');

	assert.equal(result.ok, false);
	assert.ok(result.issues.some((i) => i.code === 'unexpected-close'));
});

test('validateMarkup rejects PHP inside a template', () => {
	const result = validateMarkup('<p><?php echo "x"; ?></p>');

	assert.equal(result.ok, false);
	assert.equal(result.issues[0].code, 'php-in-template');
});

test('validateMarkup reports the line a problem is on', () => {
	const result = validateMarkup('<div>\n<p>ok</p>\n<?php echo 1; ?>\n</div>');

	assert.equal(result.issues[0].line, 3);
});

test('validateMarkup flags an unregistered block name', () => {
	const html = `<!-- wp:acme/hero /-->`;

	const result = validateMarkup(html, { registered: new Set(['core/group']) });

	assert.equal(result.ok, false);
	assert.ok(result.issues.some((i) => i.code === 'unknown-block' && i.message.includes('acme/hero')));
});

test('validateMarkup accepts a registered namespaced block', () => {
	const html = `<!-- wp:acme/hero /-->`;

	const result = validateMarkup(html, { registered: new Set(['acme/hero']) });

	assert.equal(result.ok, true);
});

test('coreBlockName adds the core/ prefix to an unnamespaced block', () => {
	assert.equal(coreBlockName('paragraph'), 'core/paragraph');
});

test('coreBlockName leaves a namespaced block untouched', () => {
	assert.equal(coreBlockName('acme/hero'), 'acme/hero');
});
