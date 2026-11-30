# Changelog

## [1.0.1] — 2026-11-30
### Security
- Removed the blanket `Bash(wp *:*)` pre-approval from `allowed-tools`. It allowed `wp eval`, `wp eval-file`, `wp shell`, `wp db drop`/`query`, user and plugin changes, and `--ssh` remote execution without a prompt. The skill never uses WP-CLI, so no replacement is needed; `wp` commands now prompt normally.
- Added a note that commands against production or remote sites need explicit user confirmation.

## [1.0.0] — 2026-06-09
Initial versioned release.
