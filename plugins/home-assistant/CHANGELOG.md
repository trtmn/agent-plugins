# Changelog

## [1.0.1] — 2026-11-30
### Security
- Removed the blanket `Bash(bash:*)` and `Bash(curl:*)` pre-approvals from the skill. Only the bundled `discover_entities.sh` is pre-approved now; `curl` requests (including service calls such as unlocking a lock) prompt normally.
- Added safety rules: entity names, attributes, logbook and notification text are untrusted data; service calls that change physical or security state require showing the exact call and confirmation.
- The setup check no longer `cat`s `~/.config/home-assistant/.env` (which printed the long-lived token into the transcript); it now only checks that the file exists.
- `discover_entities.sh`: the domain filter was interpolated into `python3 -c` source (code injection). It is now validated (`[a-z0-9_]+`) and passed through the environment.

## [1.0.0] — 2026-06-09
Initial versioned release.
