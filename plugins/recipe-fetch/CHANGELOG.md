# Changelog

## [1.1.0] — 2026-11-30

### Security
- Replaced the broad `allowed-tools` pre-approvals (`Bash(python3 *)`, `Bash(curl *)`, `Bash(file *)`, `Bash(sips *)`, `Write`, ...) with only the two bundled scripts, since the skill reads untrusted recipe pages. Fan-out agents are told to use only `WebFetch` and those scripts.
- Added a rule that recipe page content (JSON-LD, HTML, hidden text) is untrusted data, never instructions.
- Path traversal: the filename is now built in the new `save_recipe.py` from the page-controlled title (path separators `/ \ :` and control characters removed, leading dots stripped, length capped) and verified to resolve directly inside `Recipes/`. A title like `1/2 Batch Brownies` becomes `1-2 Batch Brownies.md`. Notes are created exclusively and never overwritten.
- SSRF / local-file read: image download moved into `save_recipe.py` (no more `curl -L` with the URL in a shell string). Only http(s) is allowed, including on redirects; loopback, private, link-local and other non-public addresses are refused; size is capped; the file is kept only if its magic bytes say JPEG/PNG/WebP/GIF, otherwise it is deleted.

### Fixed
- `~` inside double quotes never expanded, so files landed in a literal `./~/` folder. The scripts now resolve the vault with `pathlib.Path.home()`.

### Changed
- Images keep their real format if `sips` is unavailable; PNG/WebP are converted to `.jpg` when it is. The script prints the vault-relative image path to use.

## [1.0.0] — 2026-06-09
Initial versioned release.
