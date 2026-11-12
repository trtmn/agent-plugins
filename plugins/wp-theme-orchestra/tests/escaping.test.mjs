import { test } from 'node:test';
import assert from 'node:assert/strict';

import { unescapedOutput } from '../skills/wp-theme-orchestra/scripts/lib/escaping.mjs';

const lines = (php) => unescapedOutput(php).map((f) => f.line);

// --- must NOT flag: correct code -------------------------------------------

test('accepts a plain escaping call', () => {
	assert.deepEqual(lines('<?php echo esc_html( $label );'), []);
});

test('ignores an echo mentioned in a comment', () => {
	assert.deepEqual(lines('<?php\n// Later we echo $label here for debugging.\n'), []);
});

test('ignores an echo inside a string literal', () => {
	assert.deepEqual(lines("<?php\n$desc = 'Run echo $value to see output';\n"), []);
});

test('accepts a variable that was escaped on an earlier line', () => {
	assert.deepEqual(lines('<?php\n$safe = esc_html( $raw );\necho $safe;\n'), []);
});

test('accepts the canonical wrapper-attributes recipe', () => {
	assert.deepEqual(lines('<?php\n$wrapper_attributes = get_block_wrapper_attributes();\necho $wrapper_attributes;\n'), []);
});

test('accepts an inline wrapper-attributes call', () => {
	assert.deepEqual(
		lines("<?php echo get_block_wrapper_attributes( array( 'class' => $classes ) );"),
		[]
	);
});

test('accepts output that is not a variable', () => {
	assert.deepEqual(lines("<?php echo '<p>static</p>';"), []);
});

// --- MUST flag: unsafe output ----------------------------------------------

test('flags a raw variable echo', () => {
	assert.deepEqual(lines('<?php\necho $attributes["label"];\n'), [2]);
});

test('flags the second variable when only the first is escaped', () => {
	assert.deepEqual(lines('<?php\necho esc_html( $a ) . $b;'), [2]);
	assert.deepEqual(lines('<?php\necho esc_html( $a ), $b;'), [2]);
});

test('is not fooled by an escaping function named in a trailing comment', () => {
	assert.deepEqual(lines('<?php\necho $x; // TODO: wrap in esc_html()'), [2]);
});

test('flags printf with an unescaped argument', () => {
	assert.deepEqual(lines("<?php\nprintf( '<b>%s</b>', $_GET['n'] );"), [2]);
});

test('flags a short echo tag', () => {
	assert.deepEqual(lines('<p><?= $x ?></p>'), [1]);
});

test('flags a variable that shadows a safe name later in the file', () => {
	const php = '<?php\n$out = esc_html( $a );\n$out = get_field( "x" );\necho $out;\n';
	assert.deepEqual(lines(php), [4]);
});

test('accepts the WordPress escaping variants', () => {
	for (const fn of ['esc_html__', 'esc_attr__', 'esc_html_x', 'esc_attr_x', 'esc_url_raw', 'sanitize_text_field', 'number_format']) {
		assert.deepEqual(lines(`<?php\n$out = ${fn}( $raw, 'td' );\necho $out;\n`), [], fn);
	}
});

test('ignores an echo inside a multi-line block comment', () => {
	assert.deepEqual(lines('<?php\n/*\n * Usage: echo $name;\n */\n'), []);
});

test('accepts a numeric cast', () => {
	assert.deepEqual(lines('<?php echo (int) $x;'), []);
});

test('flags the uncast operand when only one is cast', () => {
	assert.deepEqual(lines('<?php echo (int) $x . $y;'), [1]);
});

test('flags both branches of a ternary that outputs variables', () => {
	assert.deepEqual(lines('<?php echo $cond ? $a : $b;'), [1]);
});

test('accepts a ternary between literals', () => {
	assert.deepEqual(lines("<?php echo $on ? 'yes' : 'no';"), []);
});

test('treats .= as a reassignment', () => {
	assert.deepEqual(lines('<?php\n$out = esc_html( $x );\n$out .= $raw;\necho $out;\n'), [4]);
});

test('does not treat a conditional assignment as making a variable safe', () => {
	assert.deepEqual(lines('<?php\n$out = $raw;\nif ( $flag ) { $out = esc_html( $raw ); }\necho $out;\n'), [4]);
});

test('is not confused by apostrophes in double-quoted strings', () => {
	assert.deepEqual(lines('<?php\n$a = "Don\'t"; echo $unsafe; $b = "can\'t";\n'), [2]);
});

test('reports the line number of each finding', () => {
	const php = '<?php\n$a = 1;\necho $a;\necho $b;\n';
	assert.deepEqual(lines(php), [3, 4]);
});
