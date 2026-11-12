import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
	captureText,
	codeSpanSafe,
	markdownSafe,
	safeTag,
	UNTRUSTED_BANNER,
} from '../skills/wp-theme-orchestra/scripts/lib/untrusted.mjs';

test('collapses newlines so captured text cannot forge a new line in markdown', () => {
	assert.equal(captureText('one\ntwo\r\nthree'), 'one two three');
});

test('control characters become spaces rather than joining words', () => {
	// Newlines are control characters too; replacing with a space keeps
	// "one\ntwo" readable instead of fusing it into "onetwo".
	assert.equal(captureText('a\u0000b\u001bc'), 'a b c');
});

test('caps length', () => {
	assert.ok(captureText('x'.repeat(500), 40).length <= 40);
});

test('collapses runs of whitespace', () => {
	assert.equal(captureText('  a    b  '), 'a b');
});

test('keeps ordinary text intact', () => {
	assert.equal(captureText('Meet WordPress'), 'Meet WordPress');
});

test('handles non-strings', () => {
	assert.equal(captureText(undefined), '');
	assert.equal(captureText(null), '');
	assert.equal(captureText(42), '42');
});

test('markdownSafe neutralises HTML', () => {
	assert.equal(markdownSafe('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
});

test('markdownSafe escapes backticks so a code span cannot swallow the line', () => {
	assert.equal(markdownSafe('a`b'), 'a\\`b');
});

test('markdownSafe escapes link brackets', () => {
	assert.equal(markdownSafe('[x](y)'), '\\[x\\](y)');
});

test('markdownSafe leaves ordinary text and CSS values alone', () => {
	assert.equal(markdownSafe('rgb(30, 30, 30)'), 'rgb(30, 30, 30)');
	assert.equal(markdownSafe('Meet WordPress'), 'Meet WordPress');
});

test('codeSpanSafe leaves no backtick that could end a single-backtick span early', () => {
	// A backslash escape does NOT work inside a Markdown code span: `a\`b`
	// still terminates at the second backtick. The only safe rule is that no
	// backtick survives into a code-span context.
	const out = codeSpanSafe('a`b``c');
	assert.equal(out.includes('`'), false, `still contains a backtick: ${out}`);
});

test('codeSpanSafe keeps ordinary CSS values readable', () => {
	assert.equal(codeSpanSafe('rgb(30, 30, 30)'), 'rgb(30, 30, 30)');
	assert.equal(codeSpanSafe('#f6f6f6'), '#f6f6f6');
	assert.equal(codeSpanSafe('rgba(0, 0, 0, 0)'), 'rgba(0, 0, 0, 0)');
});

test('codeSpanSafe handles empty input', () => {
	assert.equal(codeSpanSafe(undefined), '');
	assert.equal(codeSpanSafe(null), '');
});

test('safeTag accepts a real element name', () => {
	assert.equal(safeTag('section'), 'section');
	assert.equal(safeTag('my-element'), 'my-element');
});

test('safeTag replaces anything that is not an element name', () => {
	assert.equal(safeTag('script><img src=x'), 'element');
	assert.equal(safeTag(''), 'element');
	assert.equal(safeTag(undefined), 'element');
});

test('the banner names the content as untrusted data', () => {
	assert.match(UNTRUSTED_BANNER, /untrusted/i);
	assert.match(UNTRUSTED_BANNER, /never/i);
});
