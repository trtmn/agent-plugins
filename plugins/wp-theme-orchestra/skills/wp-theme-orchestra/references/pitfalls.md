# Pitfalls

Each of these was verified against WordPress source or official docs. They are the difference between a theme that looks right and one that actually works.

## Naming and API

| Wrong | Right | Why |
|---|---|---|
| `wp_register_block_template()` | `register_block_template()` | Renamed in WP 6.7; the `wp_`-prefixed form was a pre-release name. |
| `add_theme_support( 'wp-block-patterns' )` | `add_theme_support( 'core-block-patterns' )` | The `wp-` prefix never shipped. |
| `wp theme.json validate` | `curl` the schema, then `ajv-cli` against the local file | No such WP-CLI command exists — and `ajv-cli -s <url>` fails too; it treats the URL as a path. See `theme-json-guide.md`. |
| `npm i @wordpress/create-block-theme` | The **Create Block Theme plugin** | No npm package by that name exists. |
| `wp scaffold block` | `@wordpress/create-block` | The WP-CLI scaffold command is deprecated. |

## `theme.json`

- Root file: `"version": 3`, `"$schema": "https://schemas.wp.org/trunk/theme.json"`.
- `title`, `slug`, `description`, and `blockTypes` at the **root** are for style-variation *partials*, not a normal `theme.json`. The Theme Handbook's top-level key list omits them.
- Preset references inside JSON use the `var:preset|type|slug` syntax, **not** `var(--wp--preset--type--slug)`. The CSS-variable form belongs in saved HTML and inline `style` attributes.
- `settings.border.radiusSizes` requires WP 6.9+. Radius values cannot contain `(`, `)`, `calc()`, `clamp()`, or `var()` — plain values only (`4px`, `9999px`).
- Shadow presets require WP 6.5+.
- `settings.viewport` takes `{ "mobile": "...", "tablet": "..." }` at the settings level.
- `fontFace` extras (`fontDisplay`, `unicodeRange`, `fontVariationSettings`) are valid but may be ignored by older WP versions.
- Turn off what you are not defining: `defaultPalette`, `defaultFontSizes`, `defaultSpacingSizes`, `defaultGradients`, `defaultDuotone`. Otherwise the editor exposes a pile of presets the design never chose, and users pick them.

## Templates and parts

- Files are `.html`, contain block markup only, and must contain **no PHP**. PHP in a template is a hard failure.
- Core blocks omit the `core/` prefix in markup: `<!-- wp:paragraph -->`, not `<!-- wp:core/paragraph -->`.
- Dynamic blocks are **self-closing**: `<!-- wp:post-content {"layout":{"type":"constrained"}} /-->`.
- Static blocks must contain exactly the HTML their `save()` produces. Hand-written inner HTML that disagrees with `save()` produces "invalid content" in the editor.
- `templates/index.html` is the only required template. Everything else falls back to it.
- A template part referenced with `<!-- wp:template-part {"slug":"header"} -->` needs `parts/header.html`.

## Patterns

- Registered from `/patterns/*.php` with a docblock header; PHP in the file runs **once at registration**, not per render. Do not put per-request logic there.
- Required header fields: `Title`, `Slug`. Add `Categories` and `Viewport Width` where useful.
- Pattern slugs are namespaced by convention: `<theme-slug>/<name>`.
- Categories must be registered with `register_block_pattern_category()` or the pattern is filed under "Uncategorized".

## Layout

- **An `alignwide` group nested inside a constrained group collapses to `contentSize`.** `{"align":"wide","layout":{"type":"constrained"}}` inside an `alignfull` constrained group still lays its children out at 680px, because the group's own constrained layout applies. Three columns then share 680px and text wraps at ~15 characters. Fix: give the wide group an explicit `"contentSize":"1160px"` (or whatever `layout.wideSize` is). This bit all seven patterns on the first real run.
- A group with no `align` and `layout: constrained` is constrained too. A four-column mosaic inside one renders at 680/4 minus padding — roughly 90px of text per tile, which breaks words mid-syllable.

## Colour overrides

- **WordPress emits preset colour classes with `!important`.** `.has-{slug}-color { color: … !important }`. Verified in a live 7.1.4 install by reading `style.getPropertyPriority('color')` off the matched rule. Consequence: a descendant rule such as `.has-ink-background-color .has-muted-color { color: … }` **cannot win**, however specific it is. Re-colouring a preset-coloured element inside a dark band needs `!important` on your side too — which is why "never use `!important`" has a carve-out for exactly this.
- The cleaner alternative, and the one to prefer: **do not reuse a light-surface colour preset on a dark surface.** Define a second preset for the inverted case (`muted-inverse`) and use that class. No `!important` arms race, and the design system stays honest about the fact that there are two different colours.
- Symptom if you get this wrong: the design looks right in the editor preview and fails an accessibility audit on the front end with a contrast ratio that matches the *un-overridden* colour.
- **The override over-reaches.** `.has-ink-background-color .has-muted-color` also matches a *white* tile nested inside the dark band, turning light text onto white — you fix four nodes and create four new ones. Any dark-band override needs a counter-rule for nested light surfaces (`.has-ink-background-color .has-canvas-background-color .has-muted-color { … }`). Two scoped rules that fight each other is precisely why a separate inverted preset is the better answer.

## Landmarks

- **Do not pass `tagName` to `template-part` when the part already declares its landmark.** `parts/header.html` starting with `<header>` plus `{"tagName":"header"}` yields `<header>` inside `<header>`; axe reports `landmark-no-duplicate-banner` and `landmark-banner-is-top-level`. Let the part own the landmark and call it with `{"slug":"header"}`.

## WP-CLI in Docker

- WP-CLI refuses to run as root without `--allow-root`, and most Docker WordPress images run it as root. Always pass it; it is accepted and ignored when not needed.

## Blocks in a theme

Verified against `WP_Block::render()` in `wp-includes/class-wp-block.php` (the `$is_dynamic` computation at ~line 575): if a block type is unregistered, `$this->block_type` is `null`, `$is_dynamic` is false, and rendering falls through to emitting `inner_content` verbatim.

Consequences:

- **Static** blocks (a `save()` returning HTML) survive a theme switch as intact but unstyled markup.
- **Dynamic** blocks (`render.php` or `render_callback`) render **nothing**, because there is no saved HTML to fall through to.
- `theme.json` presets are lost too: `has-primary-color` classes persist with no rule behind them.

A child theme does not change any of this — its code runs only while it is active. Core blocks are never at risk; they ship in `wp-includes/blocks/`.

Therefore: `wp-orchestra-blocks` defaults to static saves, and anything genuinely dynamic is documented as a switch-away hazard or moved to a companion plugin on request.

## Security

- Escape on output in every PHP file: `esc_html()`, `esc_attr()`, `esc_url()`, `wp_kses_post()`.
- Sanitize on input.
- No `!important` except utility overrides and `prefers-reduced-motion`.
- Never call `unfiltered_html`-trusted functions on user input.

## Fonts

- Bundle only fonts with a licence that permits it — SIL OFL (Google Fonts) or your own.
- **Never** bundle Adobe Fonts / Typekit WOFF2 files. Their terms prohibit self-hosting; use their embed URL.
- A desktop licence is not a web-embedding licence.
