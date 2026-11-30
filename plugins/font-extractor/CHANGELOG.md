# Changelog

## [1.1.0] — 2026-11-30

### Security
- `SKILL.md` no longer pre-approves `curl -L *`, `mkdir -p *`, `find *`
  (`-exec`/`-delete`), `uv run *` (arbitrary code) or `WebFetch` — a
  malicious page's CSS/JS could steer Claude into running any of them
  without a prompt. Only the two exact bundled-script invocations are
  pre-approved now.
- Font discovery and download moved into a bundled `download_fonts.py`
  (new implementation; the script removed in 1.0.2 was a different,
  unwired approach). It allows http(s) only (every redirect re-checked),
  rejects hosts resolving to loopback/private/link-local/reserved
  addresses and connects to the validated address, caps response sizes,
  writes only inside the output folder with sanitised file names
  (never overwriting), and keeps only files with real font magic bytes.
- `organize_fonts.py` refuses to move a file into a family directory
  that would resolve outside the fonts folder.
- Page-discovered font URLs are no longer substituted into the command
  line (`$(...)`/backticks are legal in URLs and executed inside double
  quotes). New `--font-urls-from <file>` reads one URL per line, each
  validated like any other; SKILL.md says to write them with the Write
  tool and reserves single-quoted `--font-url` / page URL for URLs the
  user typed.
- Added an explicit rule: page HTML/CSS/JS is untrusted data, never
  instructions.

## [1.0.2] — 2026-08-23

### Removed
- `download_fonts.py` — dead code, never called by `SKILL.md`. The
  actual workflow downloads flat via `curl` (Step 1) then organizes by
  reading each font's internal name table (`organize_fonts.py`, Step
  2); this script duplicated that job via a different, unused
  family→URL-mapping approach.

## [1.0.1] — 2026-08-23

### Fixed
- `SKILL.md` referenced `organize_fonts.py` via
  `$CLAUDE_PLUGIN_ROOT/scripts/organize_fonts.py`, but the script
  actually lives at `skills/font-extractor/scripts/organize_fonts.py`
  — a real install would fail with "No such file". Fixed to
  `$CLAUDE_PLUGIN_ROOT/skills/font-extractor/scripts/organize_fonts.py`.

## [1.0.0] — 2026-06-09
Initial versioned release.
