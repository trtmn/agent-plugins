#!/usr/bin/env node
/**
 * Create the block-theme skeleton before any agent writes a file.
 *
 * Agents that hand-roll a directory forget the `style.css` header fields, and
 * a theme with a malformed header does not activate. This gives every build
 * the same valid starting point.
 *
 * Usage:
 *   node scaffold-theme.mjs --slug <slug> [--name "Theme Name"] [--out <dir>]
 *                           [--parent <parent-slug>] [--text-domain <domain>] [--force]
 *
 * Exit 0 ok, 2 usage error, 1 refused or failed. JSON to stdout.
 */

import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const DIRECTORIES = ['templates', 'parts', 'patterns', 'blocks', 'styles', 'assets/css', 'assets/fonts', 'assets/js'];

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

function fail(code, message) {
	if (code === 2) process.stderr.write(`${message}\n`);
	process.stdout.write(`${JSON.stringify({ ok: false, error: message })}\n`);
	process.exit(code);
}

function themeName(slug) {
	return slug
		.split('-')
		.filter(Boolean)
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join(' ');
}

function styleCss({ name, slug, textDomain, parent }) {
	const extra = parent ? `Template: ${parent}\n` : '';
	return `/*
Theme Name: ${name}
Description: A block theme.
Requires at least: 6.6
Tested up to: 7.1
Requires PHP: 7.4
Version: 1.0.0
License: GNU General Public License v2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html
Text Domain: ${textDomain}
${extra}Tags: block-theme, full-site-editing
*/

/* Global styles. Design tokens belong in theme.json, not here. */
`;
}

const THEME_JSON = `{
	"$schema": "https://schemas.wp.org/trunk/theme.json",
	"version": 3,
	"settings": {},
	"styles": {}
}
`;

function functionsPhp({ textDomain }) {
	const packageName = textDomain.replace(/-/g, '_');
	return `<?php
/**
 * Theme functions. Registration and hooks only — no output.
 *
 * @package ${packageName}
 */

defined( 'ABSPATH' ) || exit;

add_action(
	'after_setup_theme',
	function () {
		add_theme_support( 'wp-block-styles' );
		add_theme_support( 'editor-styles' );
	}
);

add_action(
	'init',
	function () {
		register_block_pattern_category(
			'${textDomain}',
			array( 'label' => __( '${themeName(textDomain)}', '${textDomain}' ) )
		);
	}
);
`;
}

function main() {
	const argv = process.argv.slice(2);
	const args = { slug: null, name: null, out: '.', parent: null, textDomain: null, force: false };

	for (let i = 0; i < argv.length; i++) {
		const flag = argv[i];
		if (flag === '--slug') args.slug = argv[++i];
		else if (flag === '--name') args.name = argv[++i];
		else if (flag === '--out') args.out = argv[++i];
		else if (flag === '--parent') args.parent = argv[++i];
		else if (flag === '--text-domain') args.textDomain = argv[++i];
		else if (flag === '--force') args.force = true;
		else fail(2, `unknown argument: ${flag}`);
	}

	if (!args.slug) fail(2, 'usage: scaffold-theme.mjs --slug <slug> [--name "..."] [--out <dir>] [--parent <slug>] [--force]');
	if (!SLUG_PATTERN.test(args.slug)) fail(2, `invalid slug: ${args.slug} — use lowercase letters, digits and hyphens`);

	if (args.textDomain && !SLUG_PATTERN.test(args.textDomain)) {
		fail(2, `invalid text domain: ${args.textDomain} — use lowercase letters, digits and hyphens`);
	}
	if (args.parent && !SLUG_PATTERN.test(args.parent)) {
		fail(2, `invalid parent slug: ${args.parent} — use lowercase letters, digits and hyphens`);
	}

	const textDomain = args.textDomain || args.slug;
	const name = args.name || themeName(args.slug);
	const themePath = resolve(args.out, args.slug);

	if (existsSync(themePath) && !args.force) {
		fail(1, `Theme directory already exists: ${themePath} — pass --force to reuse it.`);
	}

	for (const dir of DIRECTORIES) mkdirSync(join(themePath, dir), { recursive: true });

	const written = [];
	const writeIfAbsent = (relative, contents, { overwrite = false } = {}) => {
		const full = join(themePath, relative);
		if (existsSync(full) && !overwrite) return false;
		writeFileSync(full, contents);
		written.push(relative);
		return true;
	};

	writeIfAbsent('style.css', styleCss({ name, slug: args.slug, textDomain, parent: args.parent }));
	writeIfAbsent('theme.json', THEME_JSON);
	writeIfAbsent('functions.php', functionsPhp({ textDomain }));
	writeIfAbsent(
		'templates/index.html',
		`<!-- The parts carry their own <header> / <footer> landmarks. Passing
     tagName here would nest a banner inside a banner, which axe flags. -->
<!-- wp:template-part {"slug":"header"} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
	<!-- wp:post-content {"layout":{"type":"constrained"}} /-->
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer"} /-->
`
	);
	writeIfAbsent(
		'parts/header.html',
		`<!-- wp:group {"tagName":"header","layout":{"type":"constrained"}} -->
<header class="wp-block-group">
	<!-- wp:site-title /-->
</header>
<!-- /wp:group -->
`
	);
	writeIfAbsent(
		'parts/footer.html',
		`<!-- wp:group {"tagName":"footer","layout":{"type":"constrained"}} -->
<footer class="wp-block-group">
	<!-- wp:paragraph {"align":"center","fontSize":"small"} -->
	<p class="has-text-align-center has-small-font-size">Built with WordPress.</p>
	<!-- /wp:paragraph -->
</footer>
<!-- /wp:group -->
`
	);

	process.stdout.write(
		`${JSON.stringify({ ok: true, themePath, slug: args.slug, name, textDomain, parent: args.parent || null, written }, null, 2)}\n`
	);
}

main();
