// theme.json and stylesheet checks.
//
// These are the deterministic gates: things a machine can prove wrong without
// an opinion. Subjective review lives in the reviewer agents.

const PRESET_PATHS = {
	color: (s) => (s.color && s.color.palette) || [],
	fontFamily: (s) => (s.typography && s.typography.fontFamilies) || [],
	fontSize: (s) => (s.typography && s.typography.fontSizes) || [],
	spacing: (s) => (s.spacing && s.spacing.spacingSizes) || [],
	radius: (s) => (s.border && s.border.radiusSizes) || [],
	shadow: (s) => (s.shadow && s.shadow.presets) || [],
};

const DEFAULT_FLAGS = [
	['color', 'defaultPalette'],
	['color', 'defaultGradients'],
	['color', 'defaultDuotone'],
	['typography', 'defaultFontSizes'],
	['spacing', 'defaultSpacingSizes'],
];

/** Every preset slug a theme.json defines, grouped by preset family. */
export function collectPresetSlugs(doc) {
	const settings = (doc && doc.settings) || {};
	const result = {};

	for (const [family, read] of Object.entries(PRESET_PATHS)) {
		const presets = read(settings) || [];
		result[family] = presets.map((preset) => preset && preset.slug).filter(Boolean);
	}

	return result;
}

/**
 * Blueprint slugs that the theme.json never defines.
 * A section agent referencing an undefined slug produces a class with no rule
 * behind it — the page renders, but the design silently collapses.
 */
export function missingPresets(doc, blueprint) {
	const defined = collectPresetSlugs(doc);
	const wanted = (blueprint && blueprint.presets) || {};
	const missing = [];

	for (const [type, slugs] of Object.entries(wanted)) {
		const have = new Set(defined[type] || []);
		for (const slug of slugs || []) {
			if (!have.has(slug)) missing.push({ type, slug });
		}
	}

	return missing;
}

/** Structural problems in a theme.json. Returns [] when the file is sound. */
export function themeJsonIssues(doc) {
	const issues = [];

	if (!doc || typeof doc !== 'object') {
		return [{ path: '', message: 'theme.json did not parse to an object.' }];
	}

	if (doc.version !== 3) {
		issues.push({ path: 'version', message: `Expected "version": 3, found ${JSON.stringify(doc.version)}.` });
	}

	if (!doc.$schema) {
		issues.push({ path: '$schema', message: 'Missing "$schema": "https://schemas.wp.org/trunk/theme.json".' });
	}

	const settings = doc.settings || {};
	for (const [group, flag] of DEFAULT_FLAGS) {
		if (settings[group] && settings[group][flag] === true) {
			issues.push({
				path: `settings.${group}.${flag}`,
				message: `Default preset "${flag}" is enabled; the theme's own presets will be diluted by WordPress defaults.`,
			});
		}
	}

	return issues;
}

/**
 * Hex literals in a stylesheet. A block theme's colours belong in theme.json
 * presets; a hex here is a value that will not follow a style variation.
 */
export function hardcodedColors(css) {
	const source = String(css).replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));

	const found = [];
	const pattern = /#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-fA-F])/g;

	let match;
	while ((match = pattern.exec(source)) !== null) {
		found.push({ hex: `#${match[1].toLowerCase()}`, line: lineAt(source, match.index) });
	}

	return found;
}

function lineAt(text, index) {
	let line = 1;
	for (let i = 0; i < index && i < text.length; i++) {
		if (text[i] === '\n') line += 1;
	}
	return line;
}
