#!/usr/bin/env bash
# ensure-running.sh — make sure Obsidian is running (and its CLI/REST API is
# actually answering) before the obsidian-cli skill issues any commands.
#
# The `obsidian` CLI (bundled inside Obsidian.app, symlinked onto PATH by the
# Homebrew cask) talks to a running Obsidian instance's local REST API. If
# Obsidian isn't open, every command fails with a connection error instead of
# launching the app. This script launches it and waits until the CLI is
# actually ready, so the skill never has to special-case a cold start.
#
# macOS only (Obsidian's desktop app + this CLI are both macOS/Windows/Linux
# desktop-only; `open -a` is macOS-specific). Prints JSON to stdout; status
# messages go to stderr.
#
# No `set -u`: macOS ships /bin/bash 3.2 by default (last GPLv2 release),
# where `"${arr[@]}"` on an empty array throws "unbound variable" even
# under a plain #!/usr/bin/env bash shebang if no newer bash is on PATH.

POLL_INTERVAL=1
TIMEOUT=30
VAULT_ARG=()
if [[ -n "${1:-}" ]]; then
  VAULT_ARG=(vault="$1")
fi

probe() {
  obsidian version "${VAULT_ARG[@]}" >/dev/null 2>&1
}

if probe; then
  echo '{"ok":true,"already_running":true}'
  exit 0
fi

if ! command -v obsidian >/dev/null 2>&1; then
  echo '{"ok":false,"message":"obsidian CLI not found on PATH. Install Obsidian.app (brew install --cask obsidian) — the CLI ships inside it and Homebrew symlinks it onto PATH."}'
  exit 1
fi

case "$(uname -s)" in
  Darwin)
    echo "Obsidian not responding — launching it..." >&2
    open -a Obsidian 2>&1 >&2 || {
      echo '{"ok":false,"message":"Obsidian.app not found. Install it with: brew install --cask obsidian"}'
      exit 1
    }
    ;;
  *)
    echo '{"ok":false,"message":"Obsidian is not running and this script only knows how to launch it on macOS (open -a Obsidian). Start Obsidian manually, then retry."}'
    exit 1
    ;;
esac

elapsed=0
while (( elapsed < TIMEOUT )); do
  sleep "$POLL_INTERVAL"
  elapsed=$(( elapsed + POLL_INTERVAL ))
  if probe; then
    echo "Obsidian ready after ${elapsed}s." >&2
    echo "{\"ok\":true,\"already_running\":false,\"waited_seconds\":${elapsed}}"
    exit 0
  fi
done

echo "{\"ok\":false,\"message\":\"Obsidian launched but the CLI still isn't responding after ${TIMEOUT}s. It may still be starting up (large vault, first launch), or the Local REST API with MCP plugin may not be enabled — check Settings > Community plugins in Obsidian.\"}"
exit 1
