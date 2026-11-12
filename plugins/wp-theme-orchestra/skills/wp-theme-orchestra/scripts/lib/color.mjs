// Colour helpers shared by the token extractor and the score diff.

const TRANSPARENT = new Set(['', 'none', 'transparent', 'initial', 'inherit', 'unset', 'currentcolor']);

/**
 * Normalise a CSS colour to lowercase 6-digit hex.
 * Returns null for anything that is not an opaque-enough colour — callers
 * treat null as "this element does not contribute a colour".
 */
export function normaliseColor(value) {
	if (value === undefined || value === null) return null;

	const v = String(value).trim().toLowerCase();
	if (TRANSPARENT.has(v)) return null;

	const rgb = v.match(/^rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\)$/);
	if (rgb) {
		const alpha = rgb[4] === undefined ? 1 : parseFloat(rgb[4]);
		if (alpha < 0.05) return null;
		const channels = [rgb[1], rgb[2], rgb[3]].map((n) => Math.max(0, Math.min(255, Math.round(parseFloat(n)))));
		return `#${channels.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
	}

	const hex = v.match(/^#([0-9a-f]{3,8})$/);
	if (hex) {
		const digits = hex[1];
		if (digits.length === 3) return `#${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`;
		if (digits.length === 4) {
			// #RGBA — drop alpha, expand RGB.
			if (parseInt(digits[3], 16) / 15 < 0.05) return null;
			return `#${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`;
		}
		if (digits.length === 8) {
			if (parseInt(digits.slice(6, 8), 16) / 255 < 0.05) return null;
			return `#${digits.slice(0, 6)}`;
		}
		if (digits.length === 6) return `#${digits}`;
	}

	return null;
}

/** WCAG 2.x relative luminance of an sRGB hex colour. */
export function relativeLuminance(hex) {
	const n = parseInt(hex.slice(1), 16);
	const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
		const s = c / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** WCAG contrast ratio, rounded to 2 decimal places. Order independent. */
export function contrastRatio(fg, bg) {
	const [lighter, darker] = [relativeLuminance(fg), relativeLuminance(bg)].sort((a, b) => b - a);
	return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

/** WCAG conformance level for a contrast ratio at normal text size. */
export function wcagLevel(ratio) {
	if (ratio >= 7) return 'AAA';
	if (ratio >= 4.5) return 'AA';
	if (ratio >= 3) return 'AA-large';
	return 'FAIL';
}
