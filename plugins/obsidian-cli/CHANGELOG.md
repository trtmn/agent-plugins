# Changelog

## [1.1.0] — 2026-08-23

### Added
- `scripts/ensure-running.sh` — checks whether Obsidian is running (via the
  CLI's own `version` command) and, if not, launches it (`open -a Obsidian`
  on macOS) and polls until the CLI actually responds, instead of every
  command failing with a connection error on a cold start. SKILL.md now
  instructs running this once at the start of a session.

## [1.0.0] — 2026-06-09
Initial versioned release.
