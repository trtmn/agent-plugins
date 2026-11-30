# Changelog

## [1.0.1] — 2026-11-30

### Security
- `scripts/pushover`: GET commands (`get-app-limits`, `list-sounds`, `get-license-credits`, `get-receipt-status`) no longer put the app token on a command line (`restish ... --token "$PUSHOVER_APP_TOKEN"` was visible to other local users via `ps`). They now call the API with `curl -K -`, reading the token from a config piped on stdin. Output is JSON as before; the receipt id is validated as alphanumeric.
- `scripts/pushover`: all `jq` invocations (GET config, `send`, and POST paths) now read the app token and user key from the environment (`$ENV.PUSHOVER_APP_TOKEN`) instead of `--arg`, so the credentials are not in jq's argv either.
- `SKILL.md`: `allowed-tools` pre-approval narrowed to the read-only commands; sending notifications now prompts. Added rules that message text and recipients must come from the user, never from untrusted content.

## [1.0.0] — 2026-06-09
Initial versioned release.
