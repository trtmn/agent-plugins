---
description: Make the orchestra available outside the plugin cache — symlink its agents and commands into ~/.claude — and verify the toolchain.
---

Set up `wp-theme-orchestra` for the current machine, then report.

Why this exists: plugins load from the plugin cache, but some environments — notably the Claude Desktop app's plugin browser, which has no documented "add a marketplace" flow — are easier to serve through `~/.claude` directly. This mirrors what `self-improvement` does.

1. Resolve the plugin root (`$CLAUDE_PLUGIN_ROOT`, or the directory containing this command's plugin).
2. For each file in `agents/*.md`, create an absolute symlink at `~/.claude/agents/<name>.md`. **Absolute** paths — relative links break when the plugin cache version changes.
3. For each file in `commands/*.md`, create `~/.claude/commands/wp-theme-orchestra-<name>.md` (or `<name>.md` when unambiguous). Do not overwrite an existing non-symlink file; report the conflict instead.
4. Run `check-deps.sh` and report the result verbatim.
5. Tell the user to restart their session so the agents and commands are discovered.

Never modify `~/.zshrc`, `settings.json`, or any hook configuration. This command only creates symlinks and reports.
