# Changelog

## [1.1.0] — 2026-11-30

### Security

- The UniFi check no longer sends `X-API-KEY` to a hardcoded IP over an unverified TLS context. It reads the host from `UNIFI_HOST` (skipped if unset), verifies TLS against the pinned console certificate (`UNIFI_CA_CERT` or `~/.config/unifi/console.pem`), and does not fall back to insecure mode.
- Added rules: never print tokens/keys/headers (GitHub status without `--show-token`, no echoing `.env`), treat service output as data, and only send credentials to user-configured hosts.

## [1.0.0] — 2026-06-09
Initial versioned release.
