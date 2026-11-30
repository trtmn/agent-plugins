#!/usr/bin/env node
/**
 * Deterministic gates for a block theme.
 *
 * Everything here is provable without an opinion. Subjective judgement —
 * does it look right, is the design good — belongs to the reviewer agents.
 *
 * Usage:
 *   node validate-theme.mjs <theme-path> [--strict]
 *
 * Prints JSON to stdout. Exit 0 when clean, 1 when issues were found.
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateMarkup } from './lib/markup.mjs';
import { themeJsonIssues, hardcodedColors, missingPresets } from './lib/theme.mjs';
import { unescapedOutput } from './lib/escaping.mjs';
import { disallowedPhp, unsafeJsonStrings } from './lib/patternphp.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CORE_BLOCKS = new Set(JSON.parse(readFileSync(join(HERE, 'lib', 'core-blocks.json'), 'utf8')).blocks);

const STYLE_HEADER_FIELDS = [
	['Theme Name', /^\s*Theme Name:\s*\S+/m],
	['Version', /^\s*Version:\s*\S+/m],
	['Text Domain', /^\s*Text Domain:\s*\S+/m],
	['Requires at least', /^\s*Requires at least:\s*\S+/m],
	['Tested up to', /^\s*Tested up to:\s*\S+/m],
];

/**
 * Heading order within one template.
 *
 * Only static headings can be judged from markup: `core/heading` defaults to
 * level 2, and `core/post-title` / `core/query-title` carry a level too. The
 * post content between them is unknown at this altitude, so a template with
 * no headings of its own is simply not judged.
 */
function headingIssues(blocks) {
	const levels = [];

	for (const block of blocks) {
		let level = null;
		if (block.name === 'heading') level = block.attrs && block.attrs.level ? Number(block.attrs.level) : 2;
		else if (block.name === 'post-title' || block.name === 'query-title') {
			level = Number(block.attrs && block.attrs.level) || 2;
		} else continue;

		if (Number.isFinite(level) && level >= 1 && level <= 6) levels.push({ level, line: block.line });
	}

	if (levels.length === 0) return [];

	const issues = [];
	const h1Count = levels.filter((h) => h.level === 1).length;

	if (h1Count > 1) {
		issues.push({
			line: levels.filter((h) => h.level === 1)[1].line,
			message: `Template has ${h1Count} level-1 headings; a page should have one.`,
		});
	}

	let previous = null;
	for (const heading of levels) {
		if (previous !== null && heading.level > previous + 1) {
			issues.push({
				line: heading.line,
				message: `Heading jumps from h${previous} to h${heading.level}, skipping a level.`,
			});
		}
		previous = heading.level;
	}

	return issues;
}

function walk(root, dir, extension, { exact = false } = {}) {
	const absolute = join(root, dir);
	if (!existsSync(absolute)) return [];

	const found = [];
	for (const entry of readdirSync(absolute, { recursive: true, withFileTypes: true })) {
		if (!entry.isFile()) continue;
		// `exact` matters for manifests: `*-block.json` is a common name for a
		// data file, and treating it as a block manifest produces pure noise.
		if (exact ? entry.name !== extension : !entry.name.endsWith(extension)) continue;
		found.push(relative(root, join(entry.parentPath || entry.path, entry.name)));
	}
	return found.sort();
}

function main() {
	const argv = process.argv.slice(2);
	const blueprintFlag = argv.indexOf('--blueprint');
	const blueprintPath = blueprintFlag === -1 ? null : argv[blueprintFlag + 1];

	const positional = argv.filter((arg, i) => !arg.startsWith('--') && argv[i - 1] !== '--blueprint');
	const themePath = positional[0];
	const strict = argv.includes('--strict');

	if (!themePath) {
		process.stderr.write('usage: validate-theme.mjs <theme-path> [--strict]\n');
		process.exit(2);
	}

	const issues = [];
	const add = (code, path, message, line) => {
		issues.push(line ? { code, path, message, line } : { code, path, message });
	};

	// --- required files -----------------------------------------------------
	for (const required of ['style.css', 'theme.json', 'templates/index.html']) {
		if (!existsSync(join(themePath, required))) {
			add('missing-file', required, `Required file "${required}" is missing.`);
		}
	}

	// --- style.css header ---------------------------------------------------
	const stylePath = join(themePath, 'style.css');
	if (existsSync(stylePath)) {
		const style = readFileSync(stylePath, 'utf8');
		for (const [field, pattern] of STYLE_HEADER_FIELDS) {
			if (!pattern.test(style)) {
				add('style-css-header', 'style.css', `Theme header is missing "${field}:".`);
			}
		}
	}

	// --- theme.json ---------------------------------------------------------
	const themeJsonPath = join(themePath, 'theme.json');
	if (existsSync(themeJsonPath)) {
		let doc = null;
		try {
			doc = JSON.parse(readFileSync(themeJsonPath, 'utf8'));
		} catch (err) {
			add('theme-json-parse', 'theme.json', `theme.json is not valid JSON: ${err.message}`);
		}
		if (doc) {
			for (const issue of themeJsonIssues(doc)) {
				add('theme-json-structure', 'theme.json', issue.message);
			}

			// Every slug the blueprint promises must exist. A section agent
			// referencing an undefined slug produces a class with no rule
			// behind it: the page renders and the design silently collapses.
			if (blueprintPath) {
				try {
					const blueprint = JSON.parse(readFileSync(blueprintPath, 'utf8'));
					for (const missing of missingPresets(doc, blueprint)) {
						add(
							'missing-preset',
							'theme.json',
							`Blueprint expects a ${missing.type} preset "${missing.slug}" that theme.json does not define.`
						);
					}
				} catch (err) {
					add('blueprint-unreadable', 'theme.json', `Could not read blueprint ${blueprintPath}: ${err.message}`);
				}
			}
		}
	}

	// --- unsafe strings in theme.json and style variations -------------------
	// WordPress prints these values inside an inline <style>, so a "<" in any
	// string (or key) can close it and inject script. No legitimate preset needs one.
	for (const file of ['theme.json', ...walk(themePath, 'styles', '.json')]) {
		const full = join(themePath, file);
		if (!existsSync(full)) continue;
		try {
			for (const where of unsafeJsonStrings(JSON.parse(readFileSync(full, 'utf8')))) {
				add('unsafe-string', file, `Value at ${where} contains "<" or ">" and could break out of WordPress's inline style.`);
			}
		} catch {
			// Parse failures are reported by the theme.json structure check.
		}
	}

	// --- registered blocks --------------------------------------------------
	const registered = new Set([...CORE_BLOCKS].map((name) => `core/${name}`));
	const blockJsonFiles = walk(themePath, 'blocks', 'block.json', { exact: true });
	const REQUIRED_MANIFEST = ['apiVersion', 'name', 'title', 'category', 'textdomain'];

	for (const file of blockJsonFiles) {
		try {
			const manifest = JSON.parse(readFileSync(join(themePath, file), 'utf8'));
			if (!manifest || typeof manifest !== 'object') {
				add('block-manifest', file, 'block.json did not parse to an object.');
				continue;
			}

			for (const field of REQUIRED_MANIFEST) {
				const value = manifest[field];
				if (value === undefined || value === null || value === '') {
					add('block-manifest', file, `block.json is missing required field "${field}".`);
				}
			}

			// `apiVersion: 0` and `"3"` both survive a presence check but neither
			// is a usable declaration — 0 means legacy, a string fails validation.
			if (manifest.apiVersion !== undefined && manifest.apiVersion !== null) {
				const version = manifest.apiVersion;
				if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > 3) {
					add('block-manifest', file, `apiVersion must be the integer 1, 2 or 3; found ${JSON.stringify(version)}.`);
				}
			}

			if (typeof manifest.name === 'string' && manifest.name !== '' && !manifest.name.includes('/')) {
				add('block-manifest', file, `Block name "${manifest.name}" has no namespace; a theme block must be "theme-slug/name".`);
			}

			if (typeof manifest.name === 'string' && manifest.name.includes('/')) registered.add(manifest.name);
		} catch (err) {
			add('block-json-parse', file, `block.json could not be read: ${err.message}`);
		}
	}

	// Escaping is the first thing a human reviewer checks and the first thing a
	// script can check. This is a scanner, not a parser: it cannot see heredocs,
	// multi-line expressions or interpolation, so it is advisory. A gate that
	// claims more than it can deliver is worse than a hint.
	for (const file of walk(themePath, 'blocks', '.php')) {
		const php = readFileSync(join(themePath, file), 'utf8');
		for (const finding of unescapedOutput(php)) {
			add('unescaped-output', file, finding.message, finding.line);
		}
	}

	// --- templates and parts ------------------------------------------------
	const partFiles = new Set(
		walk(themePath, 'parts', '.html').map((file) => file.replace(/^parts\//, '').replace(/\.html$/, ''))
	);

	const htmlFiles = [...walk(themePath, 'templates', '.html'), ...walk(themePath, 'parts', '.html')];
	for (const file of htmlFiles) {
		const source = readFileSync(join(themePath, file), 'utf8');
		const result = validateMarkup(source, { registered });
		for (const issue of result.issues) {
			add(issue.code, file, issue.message, issue.line);
		}

		// A template-part pointing at a part that does not exist renders nothing.
		for (const block of result.blocks) {
			if (block.name !== 'template-part') continue;
			const slug = block.attrs && block.attrs.slug;
			if (!slug) continue;
			if (!partFiles.has(slug)) {
				add('missing-template-part', file, `Template part "${slug}" has no parts/${slug}.html.`, block.line);
			}
		}

		for (const issue of headingIssues(result.blocks)) {
			add('heading-order', file, issue.message, issue.line);
		}
	}

	// --- patterns -----------------------------------------------------------
	const patternFiles = walk(themePath, 'patterns', '.php');
	for (const file of patternFiles) {
		const source = readFileSync(join(themePath, file), 'utf8');
		if (!/^\s*\*?\s*Title:/m.test(source)) {
			add('pattern-header', file, 'Pattern is missing a "Title:" header.');
		}
		if (!/^\s*\*?\s*Slug:/m.test(source)) {
			add('pattern-header', file, 'Pattern is missing a "Slug:" header.');
		}

		// A pattern's block markup is never otherwise checked, so a typo'd block
		// reference inside one survives all the way to a broken page.
		//
		// PHP is blanked in place rather than sliced off. Slicing from the first
		// `?>` skipped files that have no closing tag, shifted every reported
		// line number, and let PHP hide real markup: a close delimiter inside a
		// PHP comment counted, while block-like text inside a PHP string became a
		// phantom block. Blanking preserves line numbers and leaves only markup.
		for (const issue of disallowedPhp(source)) {
			add('pattern-php', file, issue.message, issue.line);
		}

		const markup = source.replace(/<\?(?:php|=)?[\s\S]*?\?>/g, (span) => span.replace(/[^\n]/g, ' '));

		for (const issue of validateMarkup(markup, { registered, allowPhp: true }).issues) {
			add(issue.code, file, issue.message, issue.line);
		}
	}

	// --- stylesheets --------------------------------------------------------
	for (const file of walk(themePath, 'assets', '.css')) {
		const css = readFileSync(join(themePath, file), 'utf8');
		for (const hit of hardcodedColors(css)) {
			add('hardcoded-color', file, `Hard-coded colour ${hit.hex}; use a theme.json preset.`, hit.line);
		}
	}

	// --- report -------------------------------------------------------------
	// Advisory findings are real signals that cannot be proven mechanically.
	// They are always reported; only --strict turns them into a failure.
	const ADVISORY = new Set(['hardcoded-color', 'unescaped-output']);
	const blocking = issues.filter((issue) => !ADVISORY.has(issue.code));
	const ok = strict ? issues.length === 0 : blocking.length === 0;

	const report = {
		ok,
		themePath,
		strict,
		summary: {
			templates: walk(themePath, 'templates', '.html').length,
			parts: walk(themePath, 'parts', '.html').length,
			patterns: patternFiles.length,
			blocks: blockJsonFiles.length,
		},
		issues,
	};

	process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
	process.exit(ok ? 0 : 1);
}

main();
