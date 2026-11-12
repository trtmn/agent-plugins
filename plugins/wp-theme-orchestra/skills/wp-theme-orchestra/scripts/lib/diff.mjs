// Compare a reference score against tokens measured from the built theme.
//
// The extractor is used twice — once on the reference, once on the result —
// which makes "does the finished theme look like the reference?" a measurable
// question instead of a taste call.

const DEFAULTS = { sizeTolerance: 0.1, spacingTolerance: 0.1 };

/** Tokens that drifted between the score and the built theme. Empty means a match. */
export function diffTokens(reference, built, options = {}) {
	const { sizeTolerance, spacingTolerance } = { ...DEFAULTS, ...options };
	const drifts = [];

	const refColors = (reference && reference.color) || {};
	const builtColors = (built && built.color) || {};

	for (const [slug, ref] of Object.entries(refColors)) {
		const got = builtColors[slug];
		if (!got) {
			drifts.push({ type: 'color', slug, status: 'missing', reference: ref.hex, built: null });
			continue;
		}
		if (String(ref.hex).toLowerCase() !== String(got.hex).toLowerCase()) {
			drifts.push({ type: 'color', slug, status: 'drift', reference: ref.hex, built: got.hex });
		}
	}

	drifts.push(
		...diffScale(reference && reference.typography && reference.typography.scale, built && built.typography && built.typography.scale, 'fontSize', sizeTolerance)
	);
	drifts.push(
		...diffScale(reference && reference.spacing && reference.spacing.scale, built && built.spacing && built.spacing.scale, 'spacing', spacingTolerance)
	);

	return drifts;
}

function diffScale(referenceScale, builtScale, type, tolerance) {
	if (!Array.isArray(referenceScale)) return [];

	const builtBySlug = new Map((builtScale || []).map((entry) => [entry.slug, entry]));
	const drifts = [];

	for (const ref of referenceScale) {
		const got = builtBySlug.get(ref.slug);
		if (!got) {
			drifts.push({ type, slug: ref.slug, status: 'missing', reference: ref.px, built: null });
			continue;
		}
		const delta = Math.abs(got.px - ref.px) / ref.px;
		if (delta > tolerance) {
			drifts.push({ type, slug: ref.slug, status: 'drift', reference: ref.px, built: got.px, delta: Number(delta.toFixed(3)) });
		}
	}

	return drifts;
}
