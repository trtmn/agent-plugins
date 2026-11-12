---
name: wp-theme-orchestra
description: "Design and build a complete WordPress block theme from a reference — a live site, screenshots, a brand guide, or a written brief — using an orchestrated agent pipeline (conductor + section agents) that extracts a design system, writes theme.json, templates, patterns and custom blocks, then verifies the result against the reference with screenshots. Use whenever the user wants to create, generate, scaffold, restyle, or replicate a WordPress theme or block theme; mentions theme.json, FSE, Gutenberg blocks in a theme, block patterns, template parts, or style variations; wants to 'mimic', 'match', 'clone the style of', or 'make it look like' a website; or asks to turn a design, mockup, or brand document into a WordPress theme. If in doubt and WordPress theming or block theme generation is involved, use this skill."
allowed-tools:
  - Read
  - Write
  - Edit
  - Bash
  - Agent
  - AskUserQuestion
---

# WP Theme Orchestra

A block theme is built by an orchestra, not by one player. The **conductor** decides the score, cues each section, and stops the piece when it is off. Every section reads from the same score, so the parts fit together instead of each guessing.

## Overview

The pipeline turns a reference (URL, screenshots, brand document, or prose brief) into a working block theme, then proves the result matches the reference with screenshots and a token diff.

Six movements:

| # | Movement | Who |
|---|---|---|
| 0 | **Overture** — intake, toolchain check | you (this skill) |
| I | **Listen** — extract the design system into a *score* | `wp-orchestra-analyst` |
| II | **Compose** — turn the score into a file-level blueprint | `wp-orchestra-conductor` |
| III | **Foundations** — `theme.json`, fonts, style variations, base CSS | `wp-orchestra-foundations` |
| IV | **Ensemble** — templates ∥ patterns ∥ blocks | `wp-orchestra-templates`, `wp-orchestra-patterns`, `wp-orchestra-blocks` |
| V | **Rehearse** — validate, screenshot, review, fix | `wp-orchestra-auditor` + `wp-orchestra-review-a11y` + `wp-orchestra-review-standards` |
| VI | **Perform** — report, preview, handoff | you |

## Paths

`<skill-dir>` below means the directory this `SKILL.md` lives in. Use it rather than `$CLAUDE_PLUGIN_ROOT`: that variable is set for a plugin-provided skill but **not** for the same skill symlinked into `~/.claude/skills` for local development, and a hard dependency on it breaks the second install path silently.

## Modes

Pick the mode from the request; ask only when genuinely ambiguous.

- **build** (default) — Movements 0 → VI. "Make me a theme from this site."
- **analyse** — Movement 0 → I only. "What design system does this site use?" Produces the score and stops.
- **rehearse** — Movement V → VI against an existing theme path.

## Step 0 — Overture (intake)

Ask these, then write `.orchestra/brief.md`. Keep it to one round; use `AskUserQuestion` for the discrete ones.

1. **Reference** — URL, screenshot directory, PDF/doc, or "no reference, here's the vibe"?
2. **Theme slug + text domain** — lowercase, hyphenated, e.g. `acme-site`. Slug and text domain are usually identical.
3. **Parent theme** — standalone block theme (default) or child of Twenty Twenty-Five / Twenty Twenty-Four?
4. **Pages to cover** — which templates matter? Default: `index`, `page`, `single`, `archive`, `search`, `404`.
5. **Fonts** — use what the reference uses, or substitute open equivalents? Never bundle Adobe Typekit or commercial fonts (see `references/quality-gates.md`).
6. **Custom blocks** — which reference components cannot be expressed with core blocks? Default: none until proven necessary.
7. **Where does the theme live?** — working directory + path. Default `./<slug>`.
8. **Preview** — spin up a local site with the `wp-local` skill? Default yes if `docker` and `wp` are present.

Then run the toolchain check before anything else.

## Step 1 — Toolchain check

```bash
<skill-dir>/scripts/check-deps.sh
```

It prints JSON to stdout and names every missing tool. Report missing tools to the user plainly; do not start a build that will fail halfway. `agent-browser`, `node`, `php`, and `wp` are required to verify anything; `docker` is required only for local preview.

## Step 2 — Movement I: Listen

Dispatch **one** `wp-orchestra-analyst` agent. It is the only browser-driven agent allowed to run at this stage.

```
subagent_type: wp-orchestra-analyst
prompt: reference=<url|dir|file>, project_root=<abs>, slug=<slug>, brief=<path>
```

It writes `.orchestra/score/` (see `references/score-schema.md`). Gate before moving on:

- `design-tokens.json` parses, with ≥6 role-mapped colours and a type scale whose slugs match real heading tags
- `layout.contentSize` and `layout.wideSize` are present, and agree with any declared layout custom property on the page
- three full-page screenshots plus per-section screenshots exist
- `section-map.md` and `component-inventory.md` were **authored by the analyst**, not left as the extractor's raw output

That last one is not a formality: the generated inventory lists elements, and the design read is the whole point of this movement.

If the reference is a written brief with no visual source, skip the analyst and write the score yourself from the brief.

## Step 3 — Hand off to the conductor

Dispatch `wp-orchestra-conductor` **once**, foreground:

```
brief=<abs path>, score=<abs path>, theme_path=<abs path>, slug=<slug>
```

The conductor owns Movements II through V:

- writes `.orchestra/blueprint.json` (every file, every preset slug, every owner)
- scaffolds the skeleton with `scaffold-theme.mjs`, so no agent has to invent a `style.css` header
- dispatches `wp-orchestra-foundations` alone, then templates, patterns and blocks in parallel
- runs `validate-theme.mjs` between movements
- dispatches the auditor and both reviewers, and routes findings back to the owning agent, **two rounds maximum**

Its sequence and gate table live in `agents/wp-orchestra-conductor.md`. Do not duplicate them here and do not re-order them — one owner, one sequence.

**Everything downstream uses the blueprint's slugs verbatim.** A preset slug invented later by a section agent is a defect, not a creative choice.

## Step 4 — Verify independently

Do not take the conductor's word for it. A subagent's report is a claim; the validator is evidence.

```bash
<skill-dir>/scripts/validate-theme.mjs <theme-path>
```

If captures exist, look at the screenshots yourself. If your result disagrees with the conductor's report, that disagreement is itself a finding — say so rather than picking the one you prefer.

## Step 5 — Movement VI: Perform

Report, in this order:

- What was built: file tree, template/pattern/block counts.
- **What was verified** — with the evidence (screenshot paths, validator output, a11y result). Never claim a check you did not run.
- Token drift: the `score-diff.mjs` summary, or "not measured" and why.
- Deferred items and known gaps.
- How to preview and deploy.

## Delegation reference

You dispatch two agents directly — `wp-orchestra-analyst` and the conductor. The conductor dispatches the rest. This table is for understanding, not for you to orchestrate around.

| Agent | Invoke when | Foreground? |
|---|---|---|
| `wp-orchestra-analyst` | Movement I | Yes |
| `wp-orchestra-conductor` | Movement II (and re-entry) | Yes |
| `wp-orchestra-foundations` | Movement III | Yes |
| `wp-orchestra-templates` / `-patterns` / `-blocks` | Movement IV, in parallel | Yes |
| `wp-orchestra-auditor` | Movement V | Yes |
| `wp-orchestra-review-a11y` / `-standards` | Movement V, in parallel | Yes |

All are foreground: the pipeline gates on their verdicts, and backgrounding would end the turn before the verdicts arrive.

## Gates

Full definitions in `references/quality-gates.md`. Summary:

| Stage | Must pass |
|---|---|
| After Listen | tokens parse; ≥6 role-mapped colours; type scale; layout width; 3 screenshots |
| After Compose | every file in the blueprint; every slug used downstream is defined |
| After Foundations | schema valid; slugs match blueprint; contrast ≥ AA on body pairs; ≤2 font families |
| After Ensemble | no PHP in templates/parts; block names all registered; patterns have valid headers; blocks are static-first |
| After Rehearse | validator clean; screenshots at 375/768/1440; no overflow; console clean |

## Error handling

| Symptom | Do this |
|---|---|
| `check-deps.sh` reports a missing tool | Stop and report. Do not attempt a partial build. |
| Analyst cannot reach the site (auth, JS-only, blocked) | Tell the user; offer screenshots-of-record or a brief instead. Do not invent a design system. |
| `theme.json` fails schema validation | Report the exact failing path; re-dispatch foundations with that path. Do not hand-patch and move on. |
| Section agent invents a slug not in the blueprint | Reject the output; re-dispatch naming the offending slug. |
| Screenshots differ from the reference beyond tolerance | One fix round routed to the owning section; if it persists, report the delta. |
| Review agents disagree | The stricter finding wins; report both. |

## Verification

Before saying the theme is done:

1. `validate-theme.mjs` exits 0.
2. Three screenshots exist and you have **looked at them** — check overflow, clipping, alignment, contrast.
3. `agent-browser a11y --json` was run and its violations are either fixed or listed.
4. The token diff is reported, including its tolerance.

If any of these could not run, say so plainly in the report.

## Notes

- `.orchestra/` lives at the project root, never inside the theme directory — it must not ship to WordPress.
- Only one browser-driven agent may run at a time; `agent-browser` shares one browser session.
- Blocks ship in the theme here, which means a theme switch removes them. That is an accepted trade for client and personal sites. `wp-orchestra-blocks` therefore defaults to **static** saves, which degrade to intact-but-unstyled markup rather than vanishing.
- For distribution to wordpress.org, blocks must move to a companion plugin and the theme must pass Theme Review. Run `/wp-theme-orchestra:rehearse` with the submission gates enabled.

## Limitations

- Design-system mimic, not pixel cloning. Tokens and rhythm are reproduced; markup, copy, and assets are original.
- No PHP in templates; anything needing logic goes in `functions.php` or a block's `render.php`.
- Vision models label sections and components well but are unreliable on exact hex values and type sizes; the analyst reconciles them against measured computed styles.
- Does not write theme documentation, submission metadata, or marketing copy unless asked.
