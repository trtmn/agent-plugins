import { test } from 'node:test';
import assert from 'node:assert/strict';

import { captureText, UNTRUSTED_BANNER } from '../skills/wp-theme-orchestra/scripts/lib/untrusted.mjs';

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

test('the banner names the content as untrusted data', () => {
	assert.match(UNTRUSTED_BANNER, /untrusted/i);
	assert.match(UNTRUSTED_BANNER, /never/i);
});
