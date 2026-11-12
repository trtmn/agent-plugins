---
description: Extract a design system from a website, screenshot set, or brand document — write the score without building a theme.
---

Run Movement I only: listen, and stop.

Argument: the reference — a URL, a directory of screenshots, or a document path. `$ARGUMENTS`.

1. Decide the project root (default: the current directory). The score goes to `<root>/.orchestra/score/`.
2. For a URL: dispatch `wp-orchestra-analyst` (foreground). It runs `extract-tokens.mjs` and then reads the screenshots to name the sections properly.
3. For screenshots or a document: dispatch `wp-orchestra-analyst` with the path; it builds the score by hand against `references/score-schema.md`.
4. Report the score: colour roles, type scale and ratio, spacing base, layout widths, font families with licence status, and anything below `confidence: 0.6`.

Do not build a theme. Do not dispatch the conductor. If the user then wants a theme from that score, they run `/wp-theme-orchestra` and the score is reused.
