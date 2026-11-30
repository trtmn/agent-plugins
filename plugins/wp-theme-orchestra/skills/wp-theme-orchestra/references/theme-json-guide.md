# `theme.json` guide

Schema: `https://schemas.wp.org/trunk/theme.json`. Root file uses `"version": 3`.

The single rule that matters: **`theme.json` is the design system**. If a value belongs to the palette, type scale, spacing scale, radius, or shadow, it goes here as a preset — not into a stylesheet as a magic number. Section agents reference presets by slug; they never hard-code a hex.

## Top-level keys

```json
{
  "$schema": "https://schemas.wp.org/trunk/theme.json",
  "version": 3,
  "settings": {},
  "styles": {},
  "templateParts": [],
  "customTemplates": [],
  "patterns": []
}
```

## `settings`

### Colour

```json
"color": {
  "custom": false,
  "customDuotone": false,
  "defaultPalette": false,
  "defaultGradients": false,
  "defaultDuotone": false,
  "palette": [
    { "name": "Brand",   "slug": "brand",   "color": "#0d66cc" },
    { "name": "Surface", "slug": "surface", "color": "#ffffff" },
    { "name": "Text",    "slug": "text",    "color": "#111827" },
    { "name": "Muted",   "slug": "muted",   "color": "#6b7280" },
    { "name": "Border",  "slug": "border",  "color": "#e5e7eb" }
  ]
}
```

Produces `--wp--preset--color--{slug}`, `.has-{slug}-color`, `.has-{slug}-background-color`.

Turning off `defaultPalette` / `custom` keeps the editor honest — users can only pick the brand's colours. Do this for every default you are replacing.

### Typography

```json
"typography": {
  "fluid": true,
  "defaultFontSizes": false,
  "fontFamilies": [
    {
      "name": "Inter",
      "slug": "inter",
      "fontFamily": "Inter, system-ui, sans-serif",
      "fontFace": [
        {
          "fontFamily": "Inter",
          "fontWeight": "400 700",
          "fontStyle": "normal",
          "fontDisplay": "swap",
          "src": [ "file:./assets/fonts/inter-variable.woff2" ]
        }
      ]
    }
  ],
  "fontSizes": [
    { "name": "Body", "slug": "body", "size": "1rem",    "fluid": false },
    { "name": "H3",   "slug": "h3",   "size": "1.5rem",  "fluid": { "min": "1.25rem", "max": "1.75rem" } },
    { "name": "H2",   "slug": "h2",   "size": "2rem",    "fluid": { "min": "1.5rem",  "max": "2.5rem"  } },
    { "name": "H1",   "slug": "h1",   "size": "3rem",    "fluid": { "min": "2rem",    "max": "3.75rem" } }
  ]
}
```

`fluid: true` at the typography level plus per-size `fluid: {min, max}` gives clamp-based scaling capped at `layout.wideSize`.

### Spacing

```json
"spacing": {
  "customSpacingSize": false,
  "defaultSpacingSizes": false,
  "blockGap": true,
  "spacingSizes": [
    { "name": "XS", "slug": "xs", "size": "0.25rem" },
    { "name": "SM", "slug": "sm", "size": "0.5rem"  },
    { "name": "MD", "slug": "md", "size": "1rem"   },
    { "name": "LG", "slug": "lg", "size": "2rem"   },
    { "name": "XL", "slug": "xl", "size": "4rem"   }
  ]
}
```

### Layout

```json
"layout": { "contentSize": "720px", "wideSize": "1200px" }
```

`contentSize` is the text measure; `wideSize` is the wide/full-ish container and the cap for fluid type.

### Shadows, borders, custom

```json
"shadow": {
  "defaultPresets": false,
  "presets": [ { "name": "SM", "slug": "sm", "shadow": "0 1px 2px rgba(0,0,0,.08)" } ]
},
"border": {
  "radius": true,
  "radiusSizes": [
    { "name": "SM",   "slug": "sm",   "size": "4px" },
    { "name": "Full", "slug": "full", "size": "9999px" }
  ]
},
"custom": {
  "line": { "hairline": "1px solid var(--wp--preset--color--border)" }
}
```

`settings.custom` produces `--wp--custom--line--hairline`. Use it for anything the preset system does not model: easing curves, z-index layers, grid columns.

## `styles`

```json
"styles": {
  "color": {
    "background": "var:preset|color|surface",
    "text": "var:preset|color|text"
  },
  "typography": {
    "fontFamily": "var:preset|font-family|inter",
    "fontSize": "var:preset|font-size|body",
    "lineHeight": "1.6"
  },
  "spacing": { "blockGap": "var:preset|spacing|md" },
  "elements": {
    "heading": { "typography": { "fontWeight": "700", "lineHeight": "1.15" } },
    "h1": { "typography": { "fontSize": "var:preset|font-size|h1" } },
    "link": { "color": { "text": "var:preset|color|brand" } },
    "button": {
      "color": { "background": "var:preset|color|brand", "text": "var:preset|color|surface" },
      "border": { "radius": "var:preset|border-radius|sm" },
      "spacing": { "padding": { "top": "0.75rem", "bottom": "0.75rem", "left": "1.5rem", "right": "1.5rem" } }
    }
  },
  "blocks": {
    "core/group": { "spacing": { "blockGap": "var:preset|spacing|lg" } },
    "core/quote": { "typography": { "fontFamily": "var:preset|font-family|inter" } }
  }
}
```

**Preset syntax inside JSON is `var:preset|type|slug`.** Writing `var(--wp--preset--color--brand)` here is wrong — that form belongs in HTML and inline `style` attributes.

Valid `elements` keys: `button`, `caption`, `cite`, `heading`, `h1`–`h6`, `link`. Anything else is a block and belongs under `styles.blocks`.

## `templateParts` and `customTemplates`

```json
"templateParts": [
  { "name": "header", "title": "Header", "area": "header" },
  { "name": "footer", "title": "Footer", "area": "footer" }
],
"customTemplates": [
  { "name": "page-wide", "title": "Page (wide)", "postTypes": [ "page" ] }
],
"patterns": [ "acme-site/hero", "acme-site/cta" ]
```

`patterns` lists slugs to expose in the Pattern Directory suggestions.

## Style variations

`styles/<name>.json` — a partial that overrides `styles` only.

```json
{
  "$schema": "https://schemas.wp.org/trunk/theme.json",
  "version": 3,
  "title": "Midnight",
  "styles": {
    "color": { "background": "var:preset|color|contrast", "text": "var:preset|color|base" }
  }
}
```

Block-level and section style partials live deeper (`styles/blocks/*.json`, `styles/sections/*.json`) and need `slug` plus `blockTypes`. Use `title` for global variations; use `slug` + `blockTypes` for block/section partials.

## Validation

`ajv-cli` cannot fetch a remote schema — `-s https://…` fails with "Cannot find schema". Download it first:

```bash
mkdir -p .orchestra && SCHEMA_DIR="$(mktemp -d .orchestra/schema.XXXXXX)"
curl -sSL https://schemas.wp.org/trunk/theme.json -o "$SCHEMA_DIR/wp-theme-schema.json"
npx --yes ajv-cli@5.0.0 validate --strict=false \
  -s "$SCHEMA_DIR/wp-theme-schema.json" -d theme.json
rm -rf "$SCHEMA_DIR"
```

The schema is **JSON Schema draft-07**, not 2020-12 — do not pass `--spec=draft2020`.

Verified against Twenty Twenty-Five's own `theme.json`: it validates clean. Twenty Twenty-Four is still `"version": 2` and will be flagged — that is correct, not a bug. This pipeline always writes v3.

`scripts/validate-theme.mjs` deliberately does **not** do schema validation. It stays offline and fast so it can run between every movement; schema validation is a once-per-build step you run yourself.
