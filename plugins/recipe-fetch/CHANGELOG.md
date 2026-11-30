# Changelog

## [1.1.0] — 2026-11-30

### Security
- Replaced the broad `allowed-tools` pre-approvals (`Bash(python3 *)`, `Bash(curl *)`, `Bash(file *)`, `Bash(sips *)`, `Write`, ...) with only the two bundled scripts, since the skill reads untrusted recipe pages. Fan-out agents are told to use only `WebFetch` and those scripts.
- Added a rule that recipe page content (JSON-LD, HTML, hidden text) is untrusted data, never instructions.
- Path traversal: the filename is now built in the new `save_recipe.py` from the page-controlled title (path separators `/ \ :` and control characters removed, leading dots stripped, length capped) and verified to resolve directly inside `Recipes/`. A title like `1/2 Batch Brownies` becomes `1-2 Batch Brownies.md`. Notes are created exclusively and never overwritten.
- SSRF / local-file read: image download moved into `save_recipe.py` (no more `curl -L` with the URL in a shell string). Only http(s) is allowed, including on redirects; loopback, private, link-local and other non-public addresses are refused; size is capped; the file is kept only if its magic bytes say JPEG/PNG/WebP/GIF, otherwise it is deleted.

- Command injection: page-controlled values (title, image URL, ingredients, steps) never appear on a command line any more. `extract_jsonld.py` saves its result to a private temp JSON file and `save_recipe.py` reads it via `--data`; the only argv values are fixed flags, a strictly validated vault name (`[A-Za-z0-9][A-Za-z0-9 ._-]*`), the script-generated path and validated tags. `save_recipe.py` renders the note itself, so the heredoc and its `RECIPE_EOF` terminator are gone.
- DNS rebinding: the image host is resolved once, every address must be public, and the connection goes to that exact checked IP (SNI, Host and certificate verification stay on the hostname). This repeats on every redirect hop, and environment proxies are ignored.
- Images are never overwritten: placement uses exclusive `os.link`, adding a short content-hash suffix if the name is taken (including the `sips` conversion output).

### Fixed
- `~` inside double quotes never expanded, so files landed in a literal `./~/` folder. The scripts now resolve the vault with `pathlib.Path.home()`.

### Changed
- Images keep their real format if `sips` is unavailable; PNG/WebP are converted to `.jpg` when it is. The script prints the vault-relative image path to use.

## [1.0.0] — 2026-06-09
Initial versioned release.
