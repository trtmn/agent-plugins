# Block theme anatomy

The canonical references on disk: Twenty Twenty-Five (`wp-content/themes/twentytwentyfive/`) and Twenty Twenty-Four. Read them rather than trusting memory.

## Required files

| File | Requirement |
|---|---|
| `style.css` | Theme header comment. The only truly required file. |
| `theme.json` | `"version": 3`. Effectively required for a block theme. |
| `templates/index.html` | The only required template; everything falls back to it. |

## Recommended structure

```
<slug>/
├── style.css                 # header + minimal global CSS
├── theme.json                # the design system
├── functions.php             # registration only, no output
├── readme.txt                # human docs (required for submission, good practice always)
├── screenshot.png            # 1200×900, 4:3 (submission requirement)
├── templates/
│   ├── index.html
│   ├── page.html
│   ├── single.html
│   ├── archive.html
│   ├── search.html
│   └── 404.html
├── parts/
│   ├── header.html
│   ├── footer.html
│   └── sidebar.html
├── patterns/
│   ├── hero.php
│   ├── feature-grid.php
│   └── cta.php
├── styles/                   # style variations
│   └── alt.json
├── blocks/                   # custom blocks (theme-local)
│   └── <block-name>/
│       ├── block.json
│       ├── index.js
│       ├── edit.js
│       ├── save.js           # static-first
│       ├── render.php        # only when genuinely dynamic
│       └── style.css
└── assets/
    ├── css/
    ├── js/
    └── fonts/
```

## `style.css` header

```css
/*
Theme Name: Acme Site
Theme URI: https://example.com/
Author: Example Author
Author URI: https://example.com/
Description: A block theme for Example Co.
Requires at least: 6.6
Tested up to: 7.1
Requires PHP: 7.4
Version: 1.0.0
License: GNU General Public License v2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html
Text Domain: acme-site
Tags: block-theme, full-site-editing
*/
```

`Text Domain` must match the theme slug and every gettext call in the theme.

**Version bumps matter.** WordPress caches enqueued assets by version. Bump `Version:` whenever `assets/` changes, or browsers will serve stale CSS.

## `functions.php`

Registration and hooks only — no output, no logic that belongs in a template.

```php
<?php
/**
 * Acme Site theme functions.
 *
 * @package Acme_Site
 */

defined( 'ABSPATH' ) || exit;

add_action(
	'after_setup_theme',
	function () {
		add_theme_support( 'wp-block-styles' );
		add_theme_support( 'editor-styles' );
		add_editor_style( 'assets/css/editor.css' );
	}
);

add_action(
	'wp_enqueue_scripts',
	function () {
		$version = wp_get_theme()->get( 'Version' );
		wp_enqueue_style(
			'acme-site-global',
			get_stylesheet_directory_uri() . '/assets/css/global.css',
			array(),
			$version
		);
	}
);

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

## Template hierarchy for block themes

Block themes resolve the same hierarchy as classic themes, but templates are `.html` files and there is no `get_header()`.

| Template | Serves |
|---|---|
| `index.html` | Fallback for everything |
| `front-page.html` | Static front page |
| `home.html` | Blog posts index |
| `page.html` | A static page |
| `single.html` | A single post |
| `singular.html` | Post or page |
| `archive.html` | Archives |
| `category.html`, `tag.html` | Taxonomy archives |
| `search.html` | Search results |
| `404.html` | Not found |

Custom templates (selectable per page) are declared in `theme.json` under `customTemplates`, or registered with `register_block_template()`.

## Child theme

A child theme contains only `style.css` (with a `Template:` header naming the parent) and optionally `theme.json`, `templates/`, `parts/`, `patterns/`, `functions.php`. It inherits everything else from the parent.

Child themes do **not** isolate blocks or presets from a theme switch — see `pitfalls.md`.

## Local preview

```bash
# copy the theme into a running local site
docker cp ./<slug> <container>:/var/www/html/wp-content/themes/<slug>
docker exec <container> chown -R www-data:www-data /var/www/html/wp-content/themes/<slug>
docker exec <container> wp theme activate <slug>
docker exec <container> wp cache flush
```

`scripts/preview-sync.sh` does exactly this.
