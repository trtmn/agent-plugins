---
description: Validate, screenshot, and review an existing WordPress block theme — Movements V and VI only.
---

Run the rehearsal on a theme that already exists.

Argument: the theme path, and optionally a preview URL. `$ARGUMENTS`.

1. `node ${CLAUDE_PLUGIN_ROOT}/skills/wp-theme-orchestra/scripts/validate-theme.mjs <theme-path>`. Report the exit code and every issue code.
2. If a preview URL is given, `capture-theme.mjs <url> --a11y --out <dir>` at 375, 768, 1440.
3. Dispatch in parallel, in ONE message: `wp-orchestra-auditor`, `wp-orchestra-review-a11y`, `wp-orchestra-review-standards`. Pass the theme path, the capture directory, and `.orchestra/blueprint.json` if it exists so deliberate deferrals are not flagged.
4. Aggregate into one severity-sorted report: BLOCKER → HIGH → MEDIUM → LOW → NIT, deduping only exact duplicates. Relay each finding faithfully — do not soften it.
5. State plainly which checks ran and which could not. A validator run with no site available is not a finished rehearsal.

If `--fix` is passed, route findings to the owning section agent afterwards and re-run the validator once. Maximum two rounds.
