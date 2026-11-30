# Changelog

## [1.1.0] — 2026-11-30

### Security
- The `skills` CLI is now pinned to an exact version (`npx --yes skills@1.9.1`, package from vercel-labs/skills) instead of fetching the latest npm release on every run.
- Removed the blanket `-y` flag so the CLI's own confirmations are no longer skipped.
- Installs now default to project scope; global (`-g`) only when the user asks.
- Added explicit user confirmation of the exact `owner/repo@skill` and source URL before any add, `--all`, update, or remove; `--all` requires listing every skill first.
- The model no longer picks a skill from search results; it presents options and the user chooses.
- Registry names/descriptions and skill contents are declared untrusted data.
- No `allowed-tools` pre-approval existed for `npx`; none was added.

## [1.0.0] — 2026-06-09
Initial versioned release.
