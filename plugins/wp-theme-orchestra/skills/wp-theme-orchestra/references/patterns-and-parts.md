# Patterns and template parts

## Pattern vs template part vs custom block

Choose the lightest tool that does the job.

| Need | Tool |
|---|---|
| A reusable chunk of blocks the user inserts and edits freely | **Pattern** |
| A region every page shares (header, footer, sidebar) | **Template part** |
| New behaviour, new markup rules, or editor controls that do not exist | **Custom block** |

A pattern is a starting point, not a component. Once inserted, the user owns it. That is usually what you want and is why "just add a block" is often the wrong answer.

## Patterns

Auto-discovered from `/patterns/*.php`. No registration call needed for the pattern itself — only for its category.

```php
<?php
/**
 * Title: Hero
 * Slug: acme-site/hero
 * Categories: acme-site, featured
 * Description: Full-width hero with heading, supporting copy and a call to action.
 * Keywords: hero, banner, header
 * Viewport Width: 1280
 * Post Types: page
 */
?>
<!-- wp:group {"align":"full","style":{"spacing":{"padding":{"top":"var:preset|spacing|xl","bottom":"var:preset|spacing|xl"}}},"layout":{"type":"constrained"}} -->
<div class="wp-block-group alignfull" style="padding-top:var(--wp--preset--spacing--xl);padding-bottom:var(--wp--preset--spacing--xl)">

	<!-- wp:heading {"level":1,"fontSize":"h1"} -->
	<h1 class="wp-block-heading has-h-1-font-size">A headline that earns the scroll</h1>
	<!-- /wp:heading -->

	<!-- wp:paragraph {"fontSize":"body"} -->
	<p class="has-body-font-size">One sentence of supporting copy.</p>
	<!-- /wp:paragraph -->

	<!-- wp:buttons -->
	<div class="wp-block-buttons">
		<!-- wp:button -->
		<div class="wp-block-button"><a class="wp-block-button__link wp-element-button">Get started</a></div>
		<!-- /wp:button -->
	</div>
	<!-- /wp:buttons -->

</div>
<!-- /wp:group -->
```

Header fields: `Title` and `Slug` are required; everything else is optional. The slug is namespaced `<theme-slug>/<name>`.

### PHP in patterns

PHP in a pattern file runs **once, at registration**, not per request. Suitable for:

- `<?php echo esc_url( get_theme_file_uri( 'assets/images/hero.jpg' ) ); ?>`
- `<?php echo esc_html( get_bloginfo( 'name' ) ); ?>`
- Looping over a fixed array of items at registration time

Not suitable for: anything that must reflect current query state or user data. If it needs that, it is a block, not a pattern.

### Categories

```php
add_action(
	'init',
	function () {
		register_block_pattern_category(
			'acme-site',
			array( 'label' => __( 'Acme Site', 'acme-site' ) )
		);
	}
);
```

An unregistered category silently files the pattern under Uncategorized.

### Section archetypes worth having

| Pattern | Core blocks |
|---|---|
| `hero` | group, heading, paragraph, buttons, cover |
| `feature-grid` | columns, column, heading, paragraph |
| `logo-cloud` | group, columns, image |
| `testimonial` | quote, image, group |
| `pricing` | columns, heading, list, button |
| `faq` | details, summary, paragraph |
| `cta` | group, heading, paragraph, buttons |
| `stats` | group, columns, heading, paragraph |
| `team` | columns, image, heading, paragraph |
| `blog-teaser` | query, post-template |

Generate only the archetypes the section map actually calls for. A pattern nobody uses is a maintenance cost.

## Template parts

`parts/<slug>.html`. Declared for the editor in `theme.json`:

```json
"templateParts": [
  { "name": "header", "title": "Header", "area": "header" },
  { "name": "footer", "title": "Footer", "area": "footer" }
]
```

Included from a template:

```html
<!-- wp:template-part {"slug":"header","tagName":"header","theme":"acme-site"} /-->
```

`area` is `header`, `footer`, `uncategorized`, or (WP 6.4+) `sidebar`. Omitting `templateParts` from `theme.json` means the parts exist but do not appear in the Site Editor's part list.

## Block styles

Register a variation of a core block where you need a distinct look, rather than a new block:

```php
add_action(
	'init',
	function () {
		register_block_style(
			'core/button',
			array(
				'name' => 'outline',
				'label' => __( 'Outline', 'acme-site' ),
			)
		);
	}
);
```

Styles the variation in `theme.json`:

```json
"styles": { "blocks": { "core/button": { "variations": { "outline": {
  "color": { "background": "transparent", "text": "var:preset|color|brand" },
  "border": { "width": "1px", "style": "solid", "color": "var:preset|color|brand" }
} } } } }
```

This is the cheapest way to cover most "we need a variant" requests without shipping a block.
