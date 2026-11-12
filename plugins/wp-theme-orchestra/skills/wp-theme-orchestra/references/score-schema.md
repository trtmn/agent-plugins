# The score

Every section agent reads the same three files. This is what keeps the orchestra in tune — nine agents reading a shared score instead of nine agents guessing.

Location: `<project_root>/.orchestra/` — **never inside the theme directory**, because it must not ship to WordPress.

```
.orchestra/
├── brief.md
├── blueprint.json
├── score/
│   ├── design-tokens.json
│   ├── section-map.md
│   ├── component-inventory.md
│   ├── fonts.json
│   ├── screenshots/
│   │   ├── mobile-390.png
│   │   ├── tablet-768.png
│   │   ├── desktop-1440.png
│   │   └── sections/
│   └── raw/
│       └── network.har    # the only record of cross-origin @font-face and :root tokens
└── runs/
```

A stylesheet served from another origin cannot be read through `document.styleSheets`; the HAR is what recovers its `@font-face` rules and custom properties. Everything merged from it is additive — a value the page's own computed styles report always wins.

## `design-tokens.json`

Every **colour and type** value carries provenance (`source`, `usage`, `confidence`). Without it, downstream agents cannot tell a measured value from a guess and will treat a vision estimate as fact.

Spacing, radius, shadow and layout are aggregates over the whole page rather than individual observations; they carry no per-token provenance by design. Treat them as inferences, and cross-check the important ones against the page's own `customProperties`.

```json
{
  "meta": {
    "source": { "type": "url", "url": "https://example.com", "capturedAt": "2026-11-11T00:00:00Z" },
    "viewports": [
      { "name": "mobile",  "width": 390,  "height": 844 },
      { "name": "tablet",  "width": 768,  "height": 1024 },
      { "name": "desktop", "width": 1440, "height": 900 }
    ],
    "confidence": 0.82,
    "warnings": []
  },
  "color": {
    "brand":    { "hex": "#0d66cc", "role": "primary",  "source": "computed", "usage": 42, "confidence": 0.95 },
    "surface":  { "hex": "#ffffff", "role": "canvas",   "source": "computed", "usage": 118, "confidence": 0.99 },
    "text":     { "hex": "#111827", "role": "body-text","source": "computed", "usage": 301, "confidence": 0.99 },
    "muted":    { "hex": "#6b7280", "role": "secondary","source": "computed", "usage": 60, "confidence": 0.9 },
    "border":   { "hex": "#e5e7eb", "role": "divider",  "source": "computed", "usage": 24, "confidence": 0.85 }
  },
  "typography": {
    "families": [
      { "slug": "display", "stack": ["Fraunces", "Georgia", "serif"], "source": "cssom", "confidence": 0.9 },
      { "slug": "body",    "stack": ["Inter", "system-ui", "sans-serif"], "source": "cssom", "confidence": 0.95 }
    ],
    "scale": [
      { "slug": "h1",   "px": 60, "weight": 700, "lineHeight": 1.05, "letterSpacing": "-0.02em", "confidence": 0.9 },
      { "slug": "h2",   "px": 40, "weight": 700, "lineHeight": 1.15, "letterSpacing": "-0.01em", "confidence": 0.9 },
      { "slug": "body", "px": 17, "weight": 400, "lineHeight": 1.6,  "letterSpacing": "0",       "confidence": 0.95 }
    ],
    "ratio": 1.333
  },
  "spacing": {
    "base": 8,
    "scale": [
      { "slug": "xs", "px": 4 },
      { "slug": "sm", "px": 8 },
      { "slug": "md", "px": 16 },
      { "slug": "lg", "px": 32 },
      { "slug": "xl", "px": 64 }
    ]
  },
  "radius": { "sm": { "px": 4 }, "md": { "px": 8 }, "full": { "px": 9999 } },
  "shadow": { "sm": { "value": "0 1px 2px rgba(0,0,0,.08)" } },
  "layout": {
    "contentSize": 720,
    "wideSize": 1200,
    "breakpoints": [640, 768, 1024, 1280],
    "sectionPaddingBlock": [64, 96]
  },
  "customProperties": {
    "--brand": "#0d66cc",
    "--space-4": "1rem",
    "--radius-card": "8px"
  },
  "a11y": {
    "contrastPairs": [ { "fg": "#111827", "bg": "#ffffff", "ratio": 16.1, "wcag": "AAA" } ]
  }
}
```

`customProperties` is the page's own CSS custom properties, resolved on `:root`. When a reference has them, **prefer their names and values over the clustered ones** — they are what the designer actually chose, not what we inferred from rendered output. A variable declared only on a component scope will be absent; that is expected, not an error.

### Rules

- `source` is one of `computed`, `cssom`, `authored-css`, `network`, `vision`, `brand-guide`. Anything `vision`-sourced is a label, not a measurement, and must not overwrite a `computed` value.
- `confidence` below 0.6 means "check this before building on it"; the foundations agent should say so in its report rather than silently trusting it.
- Colours are hex in sRGB. Convert from OKLCH only at write time, never in the score.
- Type sizes are px measured at the **desktop** viewport unless a `min`/`max` pair is present.

## `section-map.md`

Ordered, per page:

```markdown
## / (home)

1. hero — full-width cover, dark background, centred stack. `sections/01-hero.png`
2. logo-cloud — 5 logos, 1 row, muted. `sections/02-logo-cloud.png`
3. feature-grid — 3 columns, icon + heading + copy. `sections/03-feature-grid.png`
4. testimonial — single quote, portrait left. `sections/04-testimonial.png`
5. cta — brand background, heading + button. `sections/05-cta.png`
6. footer — 4 columns + legal row. `sections/06-footer.png`
```

## `component-inventory.md`

One line per component, mapped to the WordPress construct that will realise it:

```markdown
| Component | Variants | Realised as |
|---|---|---|
| Primary button | default, hover, focus | `core/button` + block style `primary` |
| Card | default, featured | `core/group` + block style `card` |
| Section heading | — | `core/heading` at `h2` |
| Accordion | — | `core/details` |
| Stats strip | — | `patterns/stats.php` |
```

Anything that lands in the "realised as **custom block**" column needs a one-line justification: which core block was tried, and why it could not work. This is the guard against block sprawl.

## `fonts.json`

```json
{
  "families": [
    {
      "slug": "body",
      "stack": ["Inter", "system-ui", "sans-serif"],
      "source": "google-fonts",
      "licence": "OFL-1.1",
      "weights": ["400", "500", "700"],
      "selfHost": true,
      "files": []
    }
  ],
  "warnings": ["Adobe Fonts families cannot be self-hosted; use the embed or substitute."]
}
```

## `blueprint.json`

The conductor's plan. Every downstream agent uses these slugs verbatim.

```json
{
  "slug": "acme-site",
  "textDomain": "acme-site",
  "parent": null,
  "themePath": "./acme-site",
  "presets": {
    "color": ["brand", "surface", "text", "muted", "border"],
    "fontFamily": ["display", "body"],
    "fontSize": ["body", "h3", "h2", "h1"],
    "spacing": ["xs", "sm", "md", "lg", "xl"],
    "radius": ["sm", "md", "full"],
    "shadow": ["sm"]
  },
  "templates": ["index", "page", "single", "archive", "search", "404"],
  "parts": ["header", "footer"],
  "patterns": ["hero", "feature-grid", "testimonial", "cta", "footer-legal"],
  "blocks": [],
  "blockStyles": [ { "block": "core/button", "name": "primary" } ]
}
```
