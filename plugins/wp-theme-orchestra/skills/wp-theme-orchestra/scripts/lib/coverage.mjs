// Compare two scores by VALUE, not by slug.
//
// Slug-by-slug comparison only works when both sides were produced by the same
// extractor. A reference score carries machine-made slugs (`h2-2`,
// `body-text-3`) that no hand-authored theme will ever reproduce, so matching on
// slug reports a wall of drift that means nothing. What actually matters is:
// does the built theme contain the colours, sizes and layout the reference uses?

const DEFAULTS = { sizeTolerance: 0.1 };

/** Structural match plus palette and type coverage between two scores. */
export function compareScores(reference, built, options = {}) {
	const { sizeTolerance } = { ...DEFAULTS, ...options };

	const refColours = hexes(reference);
	const builtColours = hexes(built);
	const missingColours = refColours.filter((hex) => !builtColours.includes(hex));

	const refSizes = sizes(reference);
	const builtSizes = sizes(built);
	const missingSizes = refSizes.filter((px) => !builtSizes.some((candidate) => within(candidate, px, sizeTolerance)));

	const builtLayout = (built && built.layout) || {};
	const refLayout = (reference && reference.layout) || {};

	const layout = {
		contentSize: compareValue(refLayout.contentSize, builtLayout.contentSize, 0.02),
		wideSize: compareValue(refLayout.wideSize, builtLayout.wideSize, 0.02),
	};

	const spacingBase = compareValue(
		reference && reference.spacing && reference.spacing.base,
		built && built.spacing && built.spacing.base,
		0
	);

	const colourCoverage = ratio(refColours.length - missingColours.length, refColours.length);
	const typeCoverage = ratio(refSizes.length - missingSizes.length, refSizes.length);

	// `ok` is about STRUCTURE, not palette. A theme may drop a colour on
	// purpose — because it failed contrast, because it was near-duplicate noise,
	// because hover states are generated with color-mix. Exact set membership
	// cannot tell that from a regression, so coverage is reported for a human to
	// judge and only layout and spacing gate the build.
	const populated = refColours.length + refSizes.length > 0;

	return {
		ok: populated && layout.contentSize.match && layout.wideSize.match && spacingBase.match,
		colourCoverage,
		typeCoverage,
		missingColours,
		missingSizes,
		layout,
		spacingBase,
	};
}

function hexes(score) {
	const colours = (score && score.color) || {};
	const unique = new Set();

	for (const entry of Object.values(colours)) {
		const hex = expandHex(entry && entry.hex);
		if (hex) unique.add(hex);
	}

	return [...unique];
}

/** `#fff` and `#ffffff` are the same colour, and a set should count it once. */
function expandHex(value) {
	if (!value) return null;
	const hex = String(value).trim().toLowerCase();
	const match = /^#([0-9a-f]{3,8})$/.exec(hex);
	if (!match) return null;
	const digits = match[1];
	if (digits.length === 3) return `#${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`;
	return `#${digits.slice(0, 6)}`;
}

function sizes(score) {
	const scale = (score && score.typography && score.typography.scale) || [];
	// Non-numeric sizes are kept so they surface as missing rather than
	// vanishing — a malformed score must not report success.
	return scale.map((step) => step.px).filter((px) => px !== undefined && px !== null);
}

function within(candidate, value, tolerance) {
	if (!Number.isFinite(candidate) || !Number.isFinite(value) || value === 0) return false;
	return Math.abs(candidate - value) / value <= tolerance;
}

function compareValue(referenceValue, builtValue, tolerance) {
	const match =
		Number.isFinite(referenceValue) && Number.isFinite(builtValue)
			? Math.abs(referenceValue - builtValue) / (referenceValue || 1) <= tolerance
			: referenceValue === builtValue;

	return { reference: referenceValue ?? null, built: builtValue ?? null, match };
}

function ratio(part, whole) {
	if (!whole || whole <= 0) return 0;
	return Math.round((Math.max(0, part) / whole) * 100) / 100;
}
