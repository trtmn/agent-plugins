// Find PHP output that is not escaped.
//
// A scanner, not a parser, and deliberately conservative in what it claims: it
// reports advisories, never a clean bill of health. It cannot see heredocs,
// nowdoc bodies, or interpolation inside double-quoted strings. PHPCS with the
// WordPress standards remains the authority.
//
// Hard-won rules baked in below:
//   - a safe call protects its own arguments, not the whole expression
//   - a safe assignment only counts when it opens the statement, because an
//     assignment inside an if/else may never run
//   - `.=` invalidates a variable just as `=` does
//   - comments and string literals describe output; they are not output

const SAFE_FUNCTIONS = [
	'esc_html',
	'esc_attr',
	'esc_url',
	'esc_url_raw',
	'esc_textarea',
	'esc_js',
	'esc_html__',
	'esc_attr__',
	'esc_html_x',
	'esc_attr_x',
	'wp_kses_post',
	'wp_kses',
	'sanitize_text_field',
	'sanitize_email',
	'absint',
	'intval',
	'floatval',
	'number_format',
	'number_format_i18n',
	// Renders already-escaped attribute markup; re-escaping it would break it.
	'get_block_wrapper_attributes',
];

const SAFE_CALL = SAFE_FUNCTIONS.map((name) => `${name}\\s*\\(`).join('|');
const CAST = '\\((?:int|float|double|bool|real)\\)\\s*';
const SAFE_PREFIX = `(?:${SAFE_CALL}|${CAST})`;
const OUTPUT = /(?:^|[^$>])\b(?:echo|print|printf)\b|<\?=/;
const REASSIGN = /(\$[A-Za-z_]\w*)\s*(?:\.=|\+=|-=|\*=|\/=|=)(?!=)/g;
const SAFE_ASSIGN = new RegExp(`^\\s*(\\$[A-Za-z_]\\w*)\\s*=\\s*(?:${SAFE_CALL})`);

/** @returns {{line: number, message: string}[]} */
export function unescapedOutput(php) {
	const source = blankBlockComments(String(php || '')).split('\n');
	const safeVars = new Set();
	const findings = [];

	source.forEach((rawLine, index) => {
		const line = stripLine(rawLine);
		if (!line.trim()) return;

		trackAssignments(line, safeVars);

		const output = OUTPUT.exec(line);
		if (!output) return;

		const region = outputRegion(line.slice(output.index + output[0].length));
		const variable = firstUnsafeVariable(region, safeVars);

		if (variable) {
			findings.push({
				line: index + 1,
				message: `"${variable}" is output without an escaping function.`,
			});
		}
	});

	return findings;
}

/**
 * Blank out block comments across the whole file, preserving newlines so line
 * numbers stay honest. A docblock mentioning `echo $x` is documentation, not a
 * bug — and docblocks span lines, which a per-line pass cannot see.
 */
function blankBlockComments(text) {
	return text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
}

/**
 * Blank comments and string literals on one line so that prose about an echo is
 * not mistaken for one. Both quote styles are handled in a single pass —
 * stripping single quotes first lets an apostrophe inside a double-quoted
 * string swallow the rest of the line.
 */
function stripLine(line) {
	let out = line.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, "''");
	out = out.replace(/\/\/.*$/, '');
	out = out.replace(/#(?!\[).*$/, '');
	return out;
}

/**
 * For `cond ? a : b`, the condition is not output — only the branches are.
 * A short ternary (`$a ?: $b`) does output its left operand, so it is treated
 * as ordinary output throughout.
 */
function outputRegion(expression) {
	const question = expression.indexOf('?');
	if (question === -1) return expression;

	// `?>` closes a PHP tag and `?->` is a nullsafe call; neither is a ternary.
	if (expression[question + 1] === '>' || expression[question + 1] === '-') return expression;

	const after = expression.slice(question + 1);
	return after.startsWith(':') ? expression : after;
}

/**
 * Track which variables currently hold escaped values.
 *
 * Reassignment of any kind — including `.=` — makes a variable unsafe again.
 * A safe assignment only counts when it opens the statement: inside an
 * `if`/`else` body it may never execute, and treating it as safe is exactly
 * the false negative that lets unescaped output through.
 */
function trackAssignments(line, safeVars) {
	for (const match of line.matchAll(REASSIGN)) safeVars.delete(match[1]);

	const opener = SAFE_ASSIGN.exec(line);
	if (opener) safeVars.add(opener[1]);
}

function firstUnsafeVariable(expression, safeVars) {
	// A whole expression that is one safe call — `get_block_wrapper_attributes(
	// array( 'class' => $c ) )` — protects everything inside its parentheses.
	const start = expression.search(/\S/);
	let protectedUntil = -1;

	if (start !== -1) {
		const leading = new RegExp(`(?:${SAFE_CALL})`).exec(expression.slice(start));
		if (leading && leading.index === 0) {
			protectedUntil = matchingParen(expression, start + leading[0].length - 1);
		}
	}

	for (const match of expression.matchAll(/\$[A-Za-z_]\w*/g)) {
		if (safeVars.has(match[0])) continue;
		if (protectedUntil !== -1 && match.index < protectedUntil) continue;
		if (isWrapped(expression.slice(0, match.index))) continue;
		return match[0];
	}

	return null;
}

/** True when the variable sits directly inside a safe call or a numeric cast. */
function isWrapped(prefix) {
	return new RegExp(`${SAFE_PREFIX}\\s*$`).test(prefix);
}

/** Index just past the `)` matching the `(` at `open`, or -1. */
function matchingParen(text, open) {
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		if (text[i] === '(') depth += 1;
		else if (text[i] === ')') {
			depth -= 1;
			if (depth === 0) return i;
		}
	}
	return -1;
}
