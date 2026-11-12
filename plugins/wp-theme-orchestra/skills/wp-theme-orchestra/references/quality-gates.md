# Quality gates

Each section agent checks itself against its own gate before returning, and states pass/fail per line. The conductor re-checks the deterministic ones — an agent's self-report is a claim, not evidence.

## Gate 1 — After Listen

- [ ] `score/design-tokens.json` parses as JSON.
- [ ] ≥ 6 colours, each with a `role` and a `source`.
- [ ] A type scale with at least body, h2, and h1.
- [ ] `layout.contentSize` and `layout.wideSize` present.
- [ ] Three screenshots at 390 / 768 / 1440.
- [ ] `section-map.md` covers every page named in the brief.

## Gate 2 — After Compose

- [ ] `blueprint.json` parses.
- [ ] Every preset slug any downstream agent will reference is listed.
- [ ] Every template, part, pattern, and block is listed with its owning agent.
- [ ] No preset slug in the blueprint is absent from the score.

## Gate 3 — Foundations

- [ ] `theme.json` validates against `https://schemas.wp.org/trunk/theme.json`.
- [ ] `"version": 3` and `"$schema"` present.
- [ ] Every slug in `blueprint.presets` exists in `theme.json`.
- [ ] Default presets disabled for every type the theme defines (`defaultPalette`, `defaultFontSizes`, `defaultSpacingSizes`, `defaultGradients`, `defaultDuotone`).
- [ ] ≤ 2 font families.
- [ ] Body text on its background meets WCAG AA (≥ 4.5:1); large text ≥ 3:1.
- [ ] `layout.contentSize` and `layout.wideSize` set.
- [ ] No hard-coded hex in `assets/css/` — presets only.
- [ ] `style.css` header has `Theme Name`, `Version`, `Text Domain`, `Requires at least`, `Tested up to`.

## Gate 4 — Templates

- [ ] `templates/index.html` exists.
- [ ] Every template in the blueprint exists.
- [ ] No `<?php` in any `.html` file.
- [ ] Every block delimiter is balanced.
- [ ] Every `wp:<name>` is a registered core block or a block the theme registers.
- [ ] Dynamic blocks are self-closing.
- [ ] Every `template-part` slug has a matching `parts/<slug>.html` — **checked by `validate-theme.mjs`** (`missing-template-part`).
- [ ] Heading order is sane: exactly one `h1` per page, no skipped levels — **checked by `validate-theme.mjs`** (`heading-order`), for in-file headings only. Headings inside post content are not visible at this altitude.

## Gate 5 — Patterns

- [ ] Every pattern has a `Title:` and a `Slug:` in its docblock.
- [ ] Slug is namespaced `<theme-slug>/<name>`.
- [ ] Every category used is registered in `functions.php`.
- [ ] No PHP that depends on query state or user data.
- [ ] Preset references use `var:preset|…` in JSON and `var(--wp--preset--…)` in inline style.
- [ ] Only patterns named in `section-map.md` exist — no speculative extras.

## Gate 6 — Blocks

- [ ] `block.json` present for each block, with `apiVersion`, `name` (namespaced), `title`, `category`, `textdomain`.
- [ ] **Static-first**: `save()` returns HTML; `render.php` only where server data is genuinely required, and that need is documented.
- [ ] Every `render.php` output is escaped (`esc_html`, `esc_attr`, `esc_url`, `wp_kses_post`).
- [ ] No `!important` in block CSS.
- [ ] Registered from `functions.php` with `register_block_type()`.
- [ ] Blocks appear under `styles.blocks` in `theme.json` if they need design tokens.

## Gate 7 — Rehearse

- [ ] `validate-theme.mjs` exits 0.
- [ ] Screenshots exist at 375 / 768 / 1440 and were **looked at**.
- [ ] No horizontal overflow at 375.
- [ ] Console has no errors.
- [ ] `agent-browser a11y --json` violations are zero, or each is listed with a reason.
- [ ] Token drift between score and built theme is within tolerance (default: colours exact, sizes ±10%, spacing ±1 step).

## Submission gates (only when distributing to wordpress.org)

Not applied by default — this pipeline targets client and personal sites.

- [ ] No custom blocks in the theme (they belong in a companion plugin).
- [ ] GPL-compatible licence declared.
- [ ] All strings translatable with the theme's text domain.
- [ ] `readme.txt` with `Requires at least`, `Tested up to`, `Stable tag`, `License`.
- [ ] `screenshot.png` at 1200×900.
- [ ] Theme Check plugin passes with no errors.
- [ ] Accessibility-ready `wpaccessibility.org` guidelines met.
- [ ] No `screenshot.png`-only content, no upsell, no tracking.

## Reporting

Every agent returns this shape:

```
STATUS: pass | fail | blocked
GATE:   <which gate>
- [x] criterion
- [ ] criterion — reason it failed
FILES:  <paths written>
NOTES:  <anything the conductor must know>
```

Status means exactly one of:

- **pass** — every gate criterion is met, and you verified it rather than assuming it.
- **fail** — you did the work and a criterion is unmet. Name the criterion; the conductor will route a fix to you.
- **blocked** — you could not do the work at all, for a reason outside your control: a missing input, a file another agent had not written yet, a tool that is not available. Say which input is missing and what you would need.

"Waiting on a parallel agent" is **blocked**, not **pass**. Do not report pass for work you could not check.
