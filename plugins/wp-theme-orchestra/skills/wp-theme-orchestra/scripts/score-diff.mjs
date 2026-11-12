#!/usr/bin/env node
/**
 * Compare the reference score against tokens measured from the built theme.
 *
 * Usage:
 *   node score-diff.mjs <reference.json> <built.json> [--tolerance 0.1]
 *
 * Exit 0 when the built theme matches, 1 when it drifted, 2 on a usage or
 * read error. JSON goes to stdout.
 */

import { readFileSync } from 'node:fs';

import { diffTokens } from './lib/diff.mjs';
import { compareScores } from './lib/coverage.mjs';

function fail(message) {
	process.stdout.write(`${JSON.stringify({ ok: false, error: message })}\n`);
	process.exit(2);
}

function readJson(path) {
	try {
		return JSON.parse(readFileSync(path, 'utf8'));
	} catch (err) {
		fail(`Could not read ${path}: ${err.message}`);
	}
	return null;
}

function main() {
	const args = process.argv.slice(2);
	let tolerance = 0.1;
	const positional = [];

	for (let i = 0; i < args.length; i++) {
		if (args[i] === '--tolerance') tolerance = parseFloat(args[++i]);
		else positional.push(args[i]);
	}

	if (positional.length < 2) {
		fail('usage: score-diff.mjs <reference.json> <built.json> [--tolerance 0.1]');
	}

	const [referencePath, builtPath] = positional;
	const reference = readJson(referencePath);
	const built = readJson(builtPath);

	// Two different questions, and only one of them is usually answerable.
	// `drifts` matches slug to slug and is only meaningful when both files came
	// from the same extractor. `comparison` asks the question a designer cares
	// about — does the built theme contain the reference's colours, sizes and
	// layout — and is meaningful across a machine-extracted reference and a
	// hand-authored theme.
	const drifts = diffTokens(reference, built, { sizeTolerance: tolerance, spacingTolerance: tolerance });
	const comparison = compareScores(reference, built, { sizeTolerance: tolerance });

	process.stdout.write(
		`${JSON.stringify(
			{ ok: comparison.ok, reference: referencePath, built: builtPath, tolerance, comparison, drifts },
			null,
			2
		)}\n`
	);

	process.exit(comparison.ok ? 0 : 1);
}

main();
