// Read stylesheet bodies out of a HAR capture.
//
// `document.styleSheets.cssRules` throws for a stylesheet served from another
// origin, so the in-page sweep cannot see a CDN's @font-face rules or custom
// properties. The HAR body can: the browser fetched it, so it is in the capture
// regardless of what the page's CSSOM will admit to.

import { isSafeCssValue, safeFamilyName } from './untrusted.mjs';

/** Stylesheet responses in a HAR, with their bodies decoded. */
export function stylesheetsFromHar(doc) {
	const entries = doc && doc.log && Array.isArray(doc.log.entries) ? doc.log.entries : [];
	const sheets = [];

	for (const entry of entries) {
		const content = entry && entry.response && entry.response.content;
		if (!content) continue;

		const mimeType = String(content.mimeType || '');
		if (!mimeType.includes('css')) continue;

		let css = content.text;
		if (typeof css !== 'string') continue;
		if (content.encoding === 'base64') {
			try {
				css = Buffer.from(css, 'base64').toString('utf8');
			} catch {
				continue;
			}
		}

		sheets.push({ url: (entry.request && entry.request.url) || '', css });
	}

	return sheets;
}

/**
 * Fold what the HAR knows into the census.
 *
 * Additive only: the page's own CSSOM and computed styles win wherever they
 * have an answer, because they describe what actually rendered. The HAR fills
 * gaps — chiefly fonts and root custom properties served from another origin.
 */
export function mergeHarInto(census, doc) {
	const sheets = stylesheetsFromHar(doc);
	if (sheets.length === 0) return census;

	const faces = census.fontFaces || [];
	// Keyed by family: the score lists families, not individual faces, and a
	// face the page reported is already more trustworthy than a CDN's range.
	const seen = new Set(faces.map((face) => normaliseFamily(face.family)));

	const props = { ...(census.customProps || {}) };

	for (const sheet of sheets) {
		for (const face of fontFacesFromCss(sheet.css)) {
			const key = normaliseFamily(face.family);
			if (seen.has(key)) continue;
			seen.add(key);
			faces.push(face);
		}

		for (const [name, value] of Object.entries(rootCustomPropsFromCss(sheet.css))) {
			if (props[name] === undefined) props[name] = value;
		}
	}

	return { ...census, fontFaces: faces, customProps: props };
}

function normaliseFamily(value) {
	return String(value || '')
		.replace(/['"]/g, '')
		.trim()
		.toLowerCase();
}

/** @font-face declarations found in a block of CSS. */
export function fontFacesFromCss(css) {
	const faces = [];
	const pattern = /@font-face\s*\{([^}]*)\}/gi;

	let match;
	while ((match = pattern.exec(String(css || ''))) !== null) {
		const body = match[1];
		// Family names are re-emitted into theme.json: anything that is not a
		// plain name is dropped rather than carried forward.
		const family = safeFamilyName(readDeclaration(body, 'font-family'));
		if (!family) continue;

		faces.push({
			family,
			src: readDeclaration(body, 'src'),
			weight: readDeclaration(body, 'font-weight') || '400',
			style: readDeclaration(body, 'font-style') || 'normal',
		});
	}

	return faces;
}

function readDeclaration(body, property) {
	const match = body.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, 'i'));
	return match ? match[1].trim() : '';
}

/**
 * Custom properties declared on the document root.
 *
 * `:root` and bare `html` selectors only — a variable defined on `.card` is a
 * component detail, not a global token, and folding it into the score would
 * invent a design system the page does not have.
 */
export function rootCustomPropsFromCss(css) {
	const props = {};
	const blocks = String(css || '').match(/(?::root|html)\s*(?:,[^{]*)?\{[^}]*\}/gi) || [];

	for (const block of blocks) {
		const body = block.slice(block.indexOf('{') + 1, block.lastIndexOf('}'));
		for (const declaration of body.split(';')) {
			const index = declaration.indexOf(':');
			if (index === -1) continue;
			const name = declaration.slice(0, index).trim();
			const value = declaration.slice(index + 1).trim();
			if (/^--[A-Za-z0-9_-]+$/.test(name) && isSafeCssValue(value)) props[name] = value;
		}
	}

	return props;
}
