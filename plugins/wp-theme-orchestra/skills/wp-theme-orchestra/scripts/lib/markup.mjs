// Block markup parsing and validation.
//
// Templates and template parts are HTML in which every block is delimited by
// an HTML comment. A delimiter mismatch or a stray PHP tag is the difference
// between a theme that loads and one that shows "invalid content" everywhere.

// <!-- wp:name {json} -->, <!-- /wp:name -->, <!-- wp:name {json} /-->
const DELIMITER = /<!--\s*(\/)?wp:([a-z][a-z0-9-]*(?:\/[a-z][a-z0-9-]*)?)([\s\S]*?)-->/g;
const PHP_TAG = /<\?(?:php|=)/i;

/** Core blocks omit their namespace in markup; everything else keeps it. */
export function coreBlockName(name) {
	return name.includes('/') ? name : `core/${name}`;
}

/**
 * Parse every block delimiter in a document.
 *
 * Returns opening delimiters in document order. `closed` reports whether a
 * matching close exists, so callers can distinguish a dynamic self-closing
 * block from a static block that was never closed.
 */
export function parseBlocks(html) {
	const blocks = [];
	const stack = [];
	let match;

	DELIMITER.lastIndex = 0;
	while ((match = DELIMITER.exec(html)) !== null) {
		const isClose = Boolean(match[1]);
		const name = match[2];
		let rest = match[3].trim();

		if (isClose) {
			const top = stack.pop();
			if (top) top.closed = true;
			continue;
		}

		const selfClosing = rest.endsWith('/');
		if (selfClosing) rest = rest.slice(0, -1).trim();

		let attrs = {};
		if (rest.startsWith('{')) {
			try {
				attrs = JSON.parse(rest);
			} catch {
				attrs = {};
			}
		}

		const block = {
			name,
			attrs,
			selfClosing,
			closed: selfClosing,
			line: lineAt(html, match.index),
		};
		blocks.push(block);
		if (!selfClosing) stack.push(block);
	}

	return blocks;
}

/** Validate a template or template part. */
export function validateMarkup(html, { registered = null, allowPhp = false } = {}) {
	const issues = [];

	// Patterns may legitimately run PHP at registration time, so callers that
	// pass allowPhp still get delimiter and block-name checks without a
	// php-in-template complaint.
	const phpIndex = allowPhp ? -1 : html.search(PHP_TAG);
	if (phpIndex !== -1) {
		issues.push({
			code: 'php-in-template',
			line: lineAt(html, phpIndex),
			message: 'PHP is not allowed in block templates or template parts.',
		});
	}

	const blocks = parseBlocks(html);

	for (const block of blocks) {
		if (!block.closed) {
			issues.push({
				code: 'unclosed-block',
				line: block.line,
				message: `Block "${block.name}" is opened but never closed.`,
			});
		}
	}

	// A close with no matching open: recount opens vs closes per name.
	const counts = new Map();
	DELIMITER.lastIndex = 0;
	let match;
	while ((match = DELIMITER.exec(html)) !== null) {
		const isClose = Boolean(match[1]);
		const rest = match[3].trim();
		if (!isClose && rest.endsWith('/')) continue;
		const name = match[2];
		counts.set(name, (counts.get(name) || 0) + (isClose ? -1 : 1));
		if (isClose && (counts.get(name) || 0) < 0) {
			issues.push({
				code: 'unexpected-close',
				line: lineAt(html, match.index),
				message: `Closing delimiter for "${name}" has no matching opening delimiter.`,
			});
			counts.set(name, 0);
		}
	}

	if (registered) {
		for (const block of blocks) {
			const qualified = coreBlockName(block.name);
			if (!registered.has(qualified)) {
				issues.push({
					code: 'unknown-block',
					line: block.line,
					message: `Block "${qualified}" is not a registered block.`,
				});
			}
		}
	}

	return { ok: issues.length === 0, blocks, issues };
}

function lineAt(text, index) {
	let line = 1;
	for (let i = 0; i < index && i < text.length; i++) {
		if (text[i] === '\n') line += 1;
	}
	return line;
}
