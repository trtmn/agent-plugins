# wp-theme-orchestra

Build a WordPress block theme the way an orchestra plays a piece: one conductor, one score, nine players.

The conductor decides what the theme is and in what order it gets written. Every section agent reads the same **score** — a design system extracted from your reference — so the parts fit together instead of each guessing at the palette.

## Install

```
/plugin marketplace add trtmn/agent-plugins
/plugin install wp-theme-orchestra@agent-plugins
```

## Use

| Command                                           | Does                                                                             |
| ------------------------------------------------- | -------------------------------------------------------------------------------- |
| `/wp-theme-orchestra <url\|path>`                 | Full pipeline: listen → compose → build → rehearse → report                      |
| `/wp-theme-orchestra:analyse <url\|path>`         | Extract the design system only. "What does this site's design system look like?" |
| `/wp-theme-orchestra:rehearse <theme-path> [url]` | Validate, screenshot, and review an existing theme                               |
| `/wp-theme-orchestra:setup`                       | Symlink agents and commands into `~/.claude` and check the toolchain             |

Or just ask: _"build me a WordPress theme that looks like this site"_, _"what fonts and colours does example.com use"_, _"review my block theme"_.

## The orchestra

| Player                          | Role                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `wp-orchestra-conductor`        | Writes the blueprint, dispatches the sections, enforces the gates                  |
| `wp-orchestra-analyst`          | **The ear** — listens to the reference, writes the score                           |
| `wp-orchestra-foundations`      | **Strings** — `theme.json`, fonts, style variations. The bed everything plays over |
| `wp-orchestra-templates`        | **Brass** — templates and parts. The structure that carries weight                 |
| `wp-orchestra-patterns`         | **Woodwinds** — patterns. The expressive layer                                     |
| `wp-orchestra-blocks`           | **Percussion** — custom blocks. The parts that move                                |
| `wp-orchestra-auditor`          | **Tuner** — screenshots and token drift against the score                          |
| `wp-orchestra-review-a11y`      | **Chorus** — accessibility                                                         |
| `wp-orchestra-review-standards` | **Chorus** — WordPress coding standards                                            |

## What it produces

```
.orchestra/                 # never ships to WordPress
├── brief.md
├── blueprint.json
├── score/
│   ├── design-tokens.json  # every token carries provenance + confidence
│   ├── section-map.md
│   ├── component-inventory.md
│   ├── fonts.json
│   └── screenshots/
└── runs/

<slug>/
├── theme.json              # version 3, presets only, no magic numbers
├── style.css
├── functions.php
├── templates/  parts/  patterns/  blocks/  styles/  assets/
```

## Design stance

- **Design-system mimic, not a clone.** Tokens, typography, spacing and rhythm are reproduced. Markup, copy, imagery and logos are original. Do not redistribute a font you have no licence for — Adobe Fonts in particular.
- **Presets or nothing.** A hex in a stylesheet is a value that will not follow a style variation.
- **Blocks ship inside the theme**, so a theme switch removes them. The block agent therefore defaults to static saves, which degrade to intact-but-unstyled markup; dynamic blocks (server-rendered) vanish entirely and are flagged when used.
- **Verified means photographed.** "Done" requires a screenshot someone actually looked at.

## Scripts

| Script                         | Does                                                             |
| ------------------------------ | ---------------------------------------------------------------- |
| `check-deps.sh`                | Verifies the toolchain; names the missing tool                   |
| `scaffold-theme.mjs`           | Creates a valid skeleton before any agent writes                 |
| `extract-tokens.mjs <url>`     | Computed-style sweep + HAR capture → score, screenshots, `raw/network.har` |
| `validate-theme.mjs <path>`    | Required files, `theme.json` structure, block names, template parts, heading order, header, hard-coded colours. `--blueprint <f>` also proves every promised preset slug exists; `--strict` treats advisory findings as failures |
| `capture-theme.mjs <url>`      | Screenshots at three viewports, optional axe audit               |
| `score-diff.mjs <ref> <built>` | Value-level coverage (colours, type, layout) plus a slug-to-slug drift list |
| `preview-sync.sh`              | Copy into a running WP container and activate                    |

## Requirements

`node`, `php`, `wp` (WP-CLI), and `agent-browser`. `docker` is needed only for local preview. Run `/wp-theme-orchestra:setup` or `scripts/check-deps.sh` to check.

`npx` is used for `ajv` schema validation of `theme.json`.

## Notes

- Claude Desktop works for this in the Code tab's local and SSH sessions — it reads the same `~/.claude` as the terminal. Cloud and WSL sessions do not load plugins. Desktop does not inherit your shell's `PATH`, so a missing `wp` or `agent-browser` is the most likely first failure; `check-deps.sh` names it.
- Only one browser-driven agent runs at a time; `agent-browser` shares a single session.

## Development

```bash
node --test tests/
```

Tests use Node's built-in runner — no dependencies, no build step.

The marketplace's default is no test suite, because most plugins here are thin CLI wrappers. This one is not: the token classifier, block-markup parser and gate logic are stateful enough that a regression would produce a theme which _looks_ built but silently collapses its own design system. The suite is deliberate — do not remove it to match the default.
