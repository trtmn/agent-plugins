// The PHP a pattern file may contain.
//
// A pattern is markup with a docblock header. The only PHP it legitimately
// needs is escaped output of a theme URL or translated string. Everything
// else — variables, includes, other function calls — is rejected, because a
// pattern is generated from untrusted reference content and runs on every
// page that inserts it.

export const ALLOWED_PATTERN_CALLS = new Set([
	'echo',
	'esc_html_e',
	'esc_attr_e',
	'esc_html__',
	'esc_attr__',
	'esc_html',
	'esc_attr',
	'esc_url',
	'get_theme_file_uri',
	'get_template_directory_uri',
	'get_bloginfo',
	'home_url',
	'__',
	'_e',
]);

const lineAt = (source, index) => source.slice(0, index).split('\n').length;

/**
 * Disallowed PHP in a pattern file: `[{ line, message }]`.
 *
 * Comments (so the docblock header) are skipped. String literals are allowed
 * as arguments, but a double-quoted string that interpolates is not.
 */
export function disallowedPhp(source) {
	const issues = [];
	const text = String(source);
	const open = /<\?(?:php|=)?/g;
	let start;

	while ((start = open.exec(text)) !== null) {
		let i = start.index + start[0].length;
		const flag = (message) => issues.push({ line: lineAt(text, i), message });

		scan: while (i < text.length) {
			const char = text[i];

			if (/\s/.test(char)) {
				i++;
			} else if (text.startsWith('?>', i)) {
				i += 2;
				break;
			} else if (text.startsWith('/*', i)) {
				const end = text.indexOf('*/', i + 2);
				i = end === -1 ? text.length : end + 2;
			} else if (text.startsWith('//', i) || char === '#') {
				while (i < text.length && text[i] !== '\n' && !text.startsWith('?>', i)) i++;
			} else if (char === "'" || char === '"') {
				let j = i + 1;
				while (j < text.length && text[j] !== char) j += text[j] === '\\' ? 2 : 1;
				const literal = text.slice(i + 1, j);
				if (char === '"' && /[$]|\{/.test(literal)) flag('Interpolated string in pattern PHP.');
				i = j + 1;
			} else if (/[A-Za-z_\\]/.test(char)) {
				let j = i;
				while (j < text.length && /[\w\\]/.test(text[j])) j++;
				const name = text.slice(i, j).replace(/^\\/, '');
				if (!ALLOWED_PATTERN_CALLS.has(name)) flag(`"${name}" is not allowed in pattern PHP.`);
				i = j;
			} else if (/[0-9(),;]/.test(char)) {
				i++;
			} else {
				flag(`Unexpected "${char}" in pattern PHP.`);
				i++;
				if (issues.length > 50) break scan;
			}
		}

		open.lastIndex = Math.max(i, open.lastIndex);
	}

	return issues;
}

/** Every string value in a parsed JSON document that could close a style block. */
export function unsafeJsonStrings(value, path = '$') {
	const hits = [];

	if (typeof value === 'string') {
		if (/[<>]/.test(value)) hits.push(path);
	} else if (Array.isArray(value)) {
		value.forEach((item, index) => hits.push(...unsafeJsonStrings(item, `${path}[${index}]`)));
	} else if (value && typeof value === 'object') {
		for (const [key, item] of Object.entries(value)) {
			// Keys are printed too (preset slugs become CSS variable names).
			if (/[<>]/.test(key)) hits.push(`${path}.${key}`);
			hits.push(...unsafeJsonStrings(item, `${path}.${key}`));
		}
	}

	return hits;
}
