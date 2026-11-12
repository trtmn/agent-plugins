#!/usr/bin/env node
/**
 * Screenshot a running site at several viewports for visual QA.
 *
 * Usage:
 *   node capture-theme.mjs <url> [--out <dir>] [--viewports 375,768,1440] [--a11y]
 *
 * Exit 0 on success, 2 on bad usage, 1 on failure. JSON to stdout.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { normaliseA11y } from './lib/a11y.mjs';

const AB_TIMEOUT_MS = 90_000;

// A private browser session, scoped to this process — the default one is shared
// with every other agent on the machine, and a concurrent navigation would
// silently swap the page.
const SESSION = `wp-theme-orchestra-${process.pid}`;

function ab(args, { allowFailure = false } = {}) {
	try {
		return execFileSync('agent-browser', ['--session', SESSION, ...args], {
			encoding: 'utf8',
			timeout: AB_TIMEOUT_MS,
			stdio: ['ignore', 'pipe', 'pipe'],
		});
	} catch (err) {
		if (allowFailure) return '';
		throw new Error(`agent-browser ${args[0]} failed: ${err.message}`);
	}
}

function parseJsonish(raw) {
	let value = String(raw).trim();
	for (let i = 0; i < 3 && typeof value === 'string'; i++) {
		try {
			value = JSON.parse(value);
		} catch {
			break;
		}
	}
	return typeof value === 'object' ? value : null;
}

function viewportName(width) {
	if (width <= 480) return 'mobile';
	if (width <= 900) return 'tablet';
	return 'desktop';
}

function main() {
	const argv = process.argv.slice(2);
	const args = { url: null, out: './.orchestra/captures', viewports: [375, 768, 1440], a11y: false };
	const positional = [];

	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === '--out') args.out = argv[++i];
		else if (argv[i] === '--viewports') args.viewports = argv[++i].split(',').map(Number).filter(Boolean);
		else if (argv[i] === '--a11y') args.a11y = true;
		else positional.push(argv[i]);
	}

	args.url = positional[0];
	if (!args.url) {
		process.stderr.write('usage: capture-theme.mjs <url> [--out <dir>] [--viewports 375,768,1440] [--a11y]\n');
		process.exit(2);
	}

	const outDir = resolve(args.out);
	mkdirSync(outDir, { recursive: true });

	ab(['open', args.url]);

	const viewports = [];
	for (const width of args.viewports) {
		const name = viewportName(width);
		process.stderr.write(`  capturing ${name} (${width}px)\n`);
		ab(['set', 'viewport', String(width), '900']);
		ab(['wait', '1000'], { allowFailure: true });

		const path = join(outDir, `${name}-${width}.png`);
		// --full matters: a viewport capture shows only the hero, which is
		// useless for judging a whole page against a reference.
		ab(['screenshot', '--full', path]);
		viewports.push({ name, width, path });
	}

	let a11y = null;
	if (args.a11y) {
		const raw = ab(['a11y', '--json'], { allowFailure: true });
		a11y = normaliseA11y(parseJsonish(raw));
		if (a11y && !a11y.ok) process.stderr.write(`  accessibility audit failed: ${a11y.error}\n`);
	}

	const consoleErrors = ab(['errors', '--clear'], { allowFailure: true }).trim();

	process.stdout.write(
		`${JSON.stringify({ ok: true, url: args.url, out: outDir, viewports, a11y, consoleErrors: consoleErrors || null }, null, 2)}\n`
	);
}

/** Close this run's private browser session; nothing else uses it. */
function cleanup() {
	try {
		execFileSync('agent-browser', ['--session', SESSION, 'close'], { stdio: 'ignore', timeout: 15_000 });
	} catch {
		/* already gone */
	}
}

try {
	main();
	cleanup();
} catch (err) {
	cleanup();
	process.stderr.write(`ERROR: ${err.message}\n`);
	process.stdout.write(`${JSON.stringify({ ok: false, error: err.message })}\n`);
	process.exit(1);
}
