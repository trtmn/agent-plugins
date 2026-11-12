// The properties the in-page census needs to read.
//
// `getPropertyValue()` is case-sensitive and takes the dashed CSS property
// name. Reading `fontSize` instead of `font-size` returns an empty string —
// silently, with no error — and the whole type scale comes back blank. So the
// map is explicit and tested rather than derived.

/** [key used in census objects, CSS property name for getPropertyValue()] */
export const PROPERTY_MAP = [
	['fontFamily', 'font-family'],
	['fontSize', 'font-size'],
	['fontWeight', 'font-weight'],
	['fontStyle', 'font-style'],
	['lineHeight', 'line-height'],
	['letterSpacing', 'letter-spacing'],
	['color', 'color'],
	['backgroundColor', 'background-color'],
	['backgroundImage', 'background-image'],
	['borderTopWidth', 'border-top-width'],
	['borderTopColor', 'border-top-color'],
	['borderTopStyle', 'border-top-style'],
	['borderTopLeftRadius', 'border-top-left-radius'],
	['borderTopRightRadius', 'border-top-right-radius'],
	['borderBottomRightRadius', 'border-bottom-right-radius'],
	['borderBottomLeftRadius', 'border-bottom-left-radius'],
	['boxShadow', 'box-shadow'],
	['paddingTop', 'padding-top'],
	['paddingRight', 'padding-right'],
	['paddingBottom', 'padding-bottom'],
	['paddingLeft', 'padding-left'],
	['marginTop', 'margin-top'],
	['marginRight', 'margin-right'],
	['marginBottom', 'margin-bottom'],
	['marginLeft', 'margin-left'],
	['gap', 'gap'],
	['rowGap', 'row-gap'],
	['columnGap', 'column-gap'],
	['display', 'display'],
	['gridTemplateColumns', 'grid-template-columns'],
	['flexDirection', 'flex-direction'],
	['justifyContent', 'justify-content'],
	['alignItems', 'align-items'],
	['maxWidth', 'max-width'],
	['width', 'width'],
	['height', 'height'],
];

/**
 * `html` and `body` are included deliberately: `body *` alone misses the page
 * canvas, so the background colour is never classified and every contrast
 * pair comes back empty.
 */
export const ELEMENT_SELECTOR = 'html, body, body *';
