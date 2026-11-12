---
description: Build a complete WordPress block theme from a reference — site, screenshots, or brief — through the conductor-orchestrated pipeline.
---

Invoke the `wp-theme-orchestra` skill in **build** mode.

Arguments, if given: the reference (URL or path) and optionally a theme slug.

1. Run the intake interview (`AskUserQuestion` for the discrete answers), then write `.orchestra/brief.md`.
2. Verify the toolchain with `check-deps.sh`. Stop and report if a required tool is missing.
3. Dispatch `wp-orchestra-analyst` (foreground) to produce the score.
4. Dispatch `wp-orchestra-conductor` (foreground) to compose the blueprint.
5. Dispatch `wp-orchestra-foundations` (foreground), alone, and wait.
6. Dispatch `wp-orchestra-templates`, `wp-orchestra-patterns`, `wp-orchestra-blocks` in ONE message — three parallel Agent calls.
7. Run `validate-theme.mjs`. Then, if a local site is up, `preview-sync.sh` and `capture-theme.mjs`. Dispatch `wp-orchestra-auditor`, `wp-orchestra-review-a11y`, and `wp-orchestra-review-standards` in parallel.
8. Route findings to the owning section agent. **Two fix rounds maximum.**
9. Report: what was built, what was verified with evidence, token drift, what was deferred, and how to preview.
