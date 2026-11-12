// Aggregate a computed-style census into design tokens.
//
// Everything here is a pure function over the census array so it can be tested
// without a browser. The browser work lives in extract-tokens.mjs.

import { normaliseColor } from './color.mjs';

const SPACING_PROPS = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginBottom', 'gap', 'rowGap', 'columnGap'];
const ROLE_PRIORITY = {
	canvas: 6,
	primary: 5,
	'body-text': 4,
	heading: 4,
	link: 3,
	surface: 3,
	text: 1,
	other: 0,
};
const SPACING_SLUGS = ['xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl'];
const RADIUS_SLUGS = ['sm', 'md', 'lg', 'xl'];

/** Group near-equal numbers and average each group. Ignores non-finite and non-positive input. */
export function clusterNumbers(values, tolerance) {
	const sorted = [...values].filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);

	const clusters = [];
	for (const value of sorted) {
		const last = clusters[clusters.length - 1];
		if (last && Math.abs(value - last.value) <= tolerance) {
			last.count += 1;
			last.value = (last.value * (last.count - 1) + value) / last.count;
		} else {
			clusters.push({ value, count: 1 });
		}
	}
	return clusters;
}

/**
 * Assign colour roles by *where* a colour was used rather than by frequency.
 * A brand button background and a brand link colour are the same hex but play
 * different roles, so the first meaningful role wins.
 */
export function classifyColors(elements) {
	const byHex = new Map();

	// A colour inherits the strongest role it plays anywhere on the page.
	// Without this, `<body>` — which usually declares the text colour first —
	// would pin every foreground colour to the generic "text" role before the
	// paragraphs and headings that give it meaning are ever seen.
	const bump = (hex, role) => {
		if (!byHex.has(hex)) byHex.set(hex, { hex, role: null, usage: 0 });
		const entry = byHex.get(hex);
		entry.usage += 1;
		if (!entry.role || ROLE_PRIORITY[role] > ROLE_PRIORITY[entry.role]) entry.role = role;
	};

	for (const el of elements) {
		const bg = normaliseColor(el.style && el.style.backgroundColor);
		const fg = normaliseColor(el.style && el.style.color);

		if (bg) {
			if (el.tag === 'body' || el.tag === 'html') bump(bg, 'canvas');
			else if (el.isButton) bump(bg, 'primary');
			else bump(bg, 'surface');
		}

		if (fg) {
			if (el.headings) bump(fg, 'heading');
			else if (el.isLink && !el.isNav) bump(fg, 'link');
			else if (el.isPara) bump(fg, 'body-text');
			else bump(fg, 'text');
		}
	}

	return [...byHex.values()]
		.map((entry) => ({ ...entry, role: entry.role || 'other' }))
		.sort((a, b) => b.usage - a.usage);
}

/**
 * Derive a type scale. Body is the size covering the most rendered *area*, not
 * the one used on the most elements — a caption repeated everywhere is still
 * smaller than the paragraph text it sits under.
 */
export function typeScale(elements) {
	const bySize = new Map();

	for (const el of elements) {
		if (!el.text || el.text.length < 3) continue;
		const size = parseFloat(el.style && el.style.fontSize);
		if (!Number.isFinite(size) || size <= 0) continue;

		const key = Math.round(size * 2) / 2;
		if (!bySize.has(key)) {
			bySize.set(key, {
				px: key,
				area: 0,
				nonHeadingArea: 0,
				count: 0,
				headings: 0,
				headingTags: {},
				weight: Number(el.style.fontWeight) || 400,
				lineHeight: parseFloat(el.style.lineHeight),
				letterSpacing: el.style.letterSpacing,
			});
		}

		const bucket = bySize.get(key);
		const area = Math.max(1, el.area || 0);
		bucket.area += area;
		bucket.count += 1;
		if (el.headings) {
			bucket.headings += 1;
			bucket.headingTags[el.tag] = (bucket.headingTags[el.tag] || 0) + 1;
		} else {
			bucket.nonHeadingArea += area;
		}
	}

	const buckets = [...bySize.values()];
	if (buckets.length === 0) return { scale: [], ratio: null };

	// Body is paragraph text, not whatever covers the most pixels. On a page
	// with one enormous hero heading, the largest area *is* the heading — so
	// prefer the size carrying the most non-heading text, and only fall back
	// to raw area when the page has no non-heading text at all.
	const body =
		[...buckets].filter((b) => b.nonHeadingArea > 0).sort((a, b) => b.nonHeadingArea - a.nonHeadingArea)[0] ||
		[...buckets].sort((a, b) => b.area - a.area)[0];

	// Name headings by the tag they actually are, not by descending size. A
	// magazine layout can put an oversized h2 above a smaller h1, and naming by
	// size alone swaps them.
	const named = [];
	const usedSlugs = new Set();

	for (const bucket of [...buckets].sort((a, b) => b.px - a.px)) {
		if (bucket.px <= body.px) continue;
		if (bucket.headings === 0 && bucket.px < body.px * 1.15) continue;

		const tag = dominantKey(bucket.headingTags);
		const base = tag || `h${Math.min(named.length + 1, 6)}`;
		let slug = base;
		let n = 2;
		while (usedSlugs.has(slug)) slug = `${base}-${n++}`;
		usedSlugs.add(slug);

		named.push({
			slug,
			px: bucket.px,
			weight: bucket.weight,
			lineHeight: ratio(bucket.lineHeight, bucket.px),
			letterSpacing: bucket.letterSpacing,
			confidence: bucket.headings > 0 ? 0.9 : 0.7,
		});
	}

	const scale = [
		...named,
		{
			slug: 'body',
			px: body.px,
			weight: body.weight,
			lineHeight: ratio(body.lineHeight, body.px),
			letterSpacing: body.letterSpacing,
			confidence: 0.95,
		},
	];

	let modularRatio = null;
	if (named.length >= 2) {
		const ratios = [];
		for (let i = 0; i < named.length - 1; i++) ratios.push(named[i].px / named[i + 1].px);
		modularRatio = Number((ratios.reduce((a, b) => a + b, 0) / ratios.length).toFixed(3));
	}

	return { scale: uniqueBy(scale, 'px'), ratio: modularRatio };
}

/** The most frequent key in a count map, or null when it is empty. */
function dominantKey(counts) {
	let best = null;
	let bestCount = 0;
	for (const [key, count] of Object.entries(counts || {})) {
		if (count > bestCount) {
			best = key;
			bestCount = count;
		}
	}
	return best;
}

function ratio(lineHeight, fontSize) {
	if (!Number.isFinite(lineHeight) || !Number.isFinite(fontSize) || fontSize === 0) return null;
	return Number((lineHeight / fontSize).toFixed(3));
}

function uniqueBy(items, key) {
	const seen = new Set();
	return items.filter((item) => {
		if (seen.has(item[key])) return false;
		seen.add(item[key]);
		return true;
	});
}

/**
 * Recover the spacing rhythm.
 *
 * Base selection prefers the *coarsest* divisor that still explains the data:
 * a design on an 8px grid is also describable as a 4px grid, but 8 is what the
 * designer chose. Ties go to the larger base.
 */
export function spacingScale(elements) {
	const values = [];
	for (const el of elements) {
		for (const prop of SPACING_PROPS) {
			const value = parseFloat(el.style && el.style[prop]);
			if (Number.isFinite(value) && value > 0 && value < 400) values.push(value);
		}
	}

	const clusters = clusterNumbers(values, 1)
		.filter((cluster) => cluster.count >= 2)
		.sort((a, b) => a.value - b.value);

	if (clusters.length === 0) return { base: 8, scale: [] };

	const total = clusters.reduce((sum, c) => sum + c.count, 0);
	const candidates = [2, 4, 6, 8, 10, 12, 16].map((base) => {
		const onGrid = clusters
			.filter((c) => Math.abs(c.value % base) < 0.51)
			.reduce((sum, c) => sum + c.count, 0);
		return { base, fit: onGrid / total };
	});

	const bestFit = Math.max(...candidates.map((c) => c.fit));
	const base = Math.max(...candidates.filter((c) => c.fit >= bestFit - 0.001).map((c) => c.base));

	return {
		base,
		scale: clusters.slice(0, SPACING_SLUGS.length).map((cluster, i) => ({
			slug: SPACING_SLUGS[i],
			px: Math.round(cluster.value),
		})),
	};
}

/** Radii, with pill values split out into their own `full` token. */
export function radiusScale(elements) {
	const values = [];
	for (const el of elements) {
		const value = parseFloat(el.style && el.style.borderTopLeftRadius);
		if (Number.isFinite(value) && value > 0) values.push(value);
	}

	const clusters = clusterNumbers(values, 1).filter((c) => c.count >= 2);
	if (clusters.length === 0) return {};

	const pills = clusters.filter((c) => c.value >= 100);
	const finite = clusters.filter((c) => c.value < 100).sort((a, b) => a.value - b.value);

	const scale = {};
	finite.slice(0, RADIUS_SLUGS.length).forEach((cluster, i) => {
		scale[RADIUS_SLUGS[i]] = { px: Math.round(cluster.value) };
	});
	if (pills.length > 0) scale.full = { px: 9999 };

	return scale;
}

/** Distinct box-shadows, ranked by how often they appear. */
export function shadows(elements) {
	const counts = new Map();
	for (const el of elements) {
		const value = el.style && el.style.boxShadow;
		if (!value || value === 'none') continue;
		counts.set(value, (counts.get(value) || 0) + 1);
	}

	return [...counts.entries()]
		.sort((a, b) => b[1] - a[1])
		.slice(0, 3)
		.map(([value, usage], i) => ({ slug: ['sm', 'md', 'lg'][i], value, usage }));
}

/** Container widths and breakpoints. */
export function layoutInfo(containers = [], mediaQueries = []) {
	const byWidth = new Map();
	for (const container of containers) {
		byWidth.set(container.width, (byWidth.get(container.width) || 0) + (container.area || 0));
	}

	const ranked = [...byWidth.entries()]
		.sort((a, b) => b[1] - a[1])
		.map(([width]) => width);

	const contentSize = ranked.find((w) => w >= 480 && w <= 900) || 720;
	const wideSize = ranked.find((w) => w > 900 && w <= 1600) || 1200;

	const breakpoints = new Set();
	for (const query of mediaQueries) {
		const matches = String(query).match(/(\d+(?:\.\d+)?)(px|em|rem)/g) || [];
		for (const match of matches) {
			const value = parseFloat(match);
			const px = /em$/.test(match) ? value * 16 : value;
			if (px >= 320 && px <= 1600) breakpoints.add(Math.round(px));
		}
	}

	return {
		contentSize: Math.round(contentSize),
		wideSize: Math.round(wideSize),
		breakpoints: [...breakpoints].sort((a, b) => a - b),
	};
}
