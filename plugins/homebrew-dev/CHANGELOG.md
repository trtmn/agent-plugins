# Changelog

## [1.0.1] — 2026-11-30

### Security
- Replaced the blanket `Bash(brew:*)`, `Bash(git:*)` and `Bash(gh:*)` pre-approvals with read-only subcommands (`brew audit/style/info/livecheck/fetch`, `git status/diff/log`, `gh repo/pr/release view`, `shasum -a 256`). Installs, taps, pushes, deletes, `gh auth token`/`secret` and similar now prompt normally.
- Added a Safety section: confirm third-party taps with the user before tapping or installing, since they run that tap's code.

## [1.0.0] — 2026-06-09
Initial versioned release.
