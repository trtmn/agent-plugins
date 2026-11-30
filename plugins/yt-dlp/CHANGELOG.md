# Changelog

All notable changes to the `yt-dlp` plugin are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] — 2026-11-30

### Security
- The skill no longer pre-approves bare `Bash` in `allowed-tools`; commands now prompt normally.
- `/ytdlp` no longer pastes `$ARGUMENTS` unquoted into a shell line. Each flag and URL is passed as its own single-quoted argument, and the script rejects any URL that is not `http://` or `https://`.
- The download runs in a new Bash-only `ytdlp-runner` subagent instead of a general-purpose one.
- Video titles, descriptions, and other metadata are documented as untrusted data in the skill, command, and agent.

### Fixed
- `ytdlp.py` now loads `~/.claude/yt-dlp/.env` explicitly. Previously `load_dotenv()` searched upward from the plugin cache, so the documented file was never read and an unrelated `.env` could be.
- Cookies now work: the script passed the cookie file's contents as a `cookies` option, which yt-dlp ignores. It now passes the file path as `cookiefile`.

## [1.0.0] — 2026-08-23

### Added
- Initial plugin release, ported from a personal `~/.claude/skills/yt-dlp` skill.
- `ytdlp.py` — download (video/thumbnails/subtitles), Apple TV compatibility
  conversion (HEVC/AAC MP4 via `ffmpeg`, hardware-accelerated on Apple
  Silicon with a software fallback), optional rsync/SSH sync to a remote
  media server, and an optional Jellyfin library-refresh trigger.
- `/ytdlp` slash command, delegating the actual run to a background Haiku
  subagent so verbose yt-dlp/ffmpeg/rsync output never enters the main
  model's context.
- All personal infrastructure (remote host, remote path, local-machine
  detection) is now driven entirely by environment variables with no
  hardcoded defaults — the original personal skill hardcoded a specific
  Tailscale hostname, SSH username, and remote filesystem path.
