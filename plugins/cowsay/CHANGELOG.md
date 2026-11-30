# Changelog

## [1.0.1] — 2026-11-30
### Security
- Removed the `Bash(bash */cowsay.sh:*)` pre-approval: the mid-pattern `*` matched any text, so `bash -c '<anything>' x/cowsay.sh` or a repo-planted `cowsay.sh` ran without a prompt. The script now prompts normally.
- SKILL.md now points at the real bundled script, `${CLAUDE_PLUGIN_ROOT}/skills/cowsay/scripts/cowsay.sh` (the old `/mnt/skills/user/...` path does not exist under Claude Code and sent Claude searching for any `cowsay.sh`), and says to never run any other copy.
- The remaining `uvx` pre-approval is pinned to `cowsay@6.1 --text=`; `cowsay.sh` uses the same pinned version and passes the message as `--text=VALUE` (quoted, `exec`, no eval), so text starting with `-` is not parsed as an option.

## [1.0.0] — 2026-06-09
Initial versioned release.
